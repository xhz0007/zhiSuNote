import { pool } from '../../db';
import { canAccessNote } from '../../middleware/permission';
import { sanitizePrompt } from './sanitizer';
import { checkRateLimit, withTimeout } from './guard';
import { getAiProvider } from './providers';
import { getEffectiveOrgAiRuntimeConfig } from './ai-config.service';

export class ForbiddenError extends Error {
  constructor(message = 'Access denied: insufficient permissions to access this note') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends Error {
  constructor(message = 'Resource not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

async function recordAiAuditLog(params: {
  userId: string;
  noteId?: string;
  provider: string;
  model: string;
  action: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costEstimateUsd: number;
  latencyMs: number;
  status: string;
  sanitizedPrompt: string;
}) {
  try {
    await pool.query(
      `INSERT INTO ai_audit_logs (
        user_id, note_id, provider, model, action,
        prompt_tokens, completion_tokens, total_tokens,
        cost_estimate_usd, latency_ms, status, sanitized_prompt
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        params.userId,
        params.noteId || null,
        params.provider,
        params.model,
        params.action,
        params.promptTokens,
        params.completionTokens,
        params.totalTokens,
        params.costEstimateUsd,
        params.latencyMs,
        params.status,
        params.sanitizedPrompt.substring(0, 1000), // preserve first 1k chars for auditing
      ]
    );
  } catch (err) {
    console.error('[AiAuditLog] Failed to persist audit record:', err);
  }
}

export async function summarizeNote(
  userId: string,
  noteId: string,
  options?: { provider?: string; model?: string }
) {
  // 1. Strict RBAC Check: Ensure user has read permissions on this note
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to access or summarize this note.');
  }

  // 2. Fetch Note Content & Organization Context
  const { rows } = await pool.query(
    `SELECT n.id, n.title, n.content, w.org_id
     FROM notes n
     JOIN notebooks nb ON n.notebook_id = nb.id
     JOIN workspaces w ON nb.workspace_id = w.id
     WHERE n.id = $1`,
    [noteId]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const note = rows[0];

  // 3. Resolve Organization Effective AI Runtime Config (Requirement A.4)
  const runtimeConfig = await getEffectiveOrgAiRuntimeConfig(note.org_id);

  // 4. Rate Limit Guard
  checkRateLimit(userId);

  // 5. Data Sanitization Pipeline (Mask PII, tokens, passwords, keys)
  const rawPrompt = `Title: ${note.title}\n\nContent:\n${note.content}`;
  const { sanitizedText, redactionCount } = sanitizePrompt(rawPrompt);

  const provider = getAiProvider(options?.provider, runtimeConfig);
  const startTime = Date.now();

  try {
    // 6. Execute with Timeout Guard
    const aiRes = await withTimeout((signal) =>
      provider.generate(
        {
          prompt: `Please provide a concise executive summary of the following document:\n\n${sanitizedText}`,
          systemPrompt: 'You are an enterprise knowledge base assistant. Summarize notes clearly and factually.',
          signal,
        },
        options?.model || runtimeConfig.model,
        runtimeConfig
      ),
      runtimeConfig.timeoutMs
    );

    // 6. Record Audit Log & Cost
    await recordAiAuditLog({
      userId,
      noteId,
      provider: aiRes.provider,
      model: aiRes.model,
      action: 'summarize',
      promptTokens: aiRes.promptTokens,
      completionTokens: aiRes.completionTokens,
      totalTokens: aiRes.totalTokens,
      costEstimateUsd: aiRes.costEstimateUsd,
      latencyMs: aiRes.latencyMs,
      status: 'success',
      sanitizedPrompt: sanitizedText,
    });

    return {
      summary: aiRes.text,
      metadata: {
        provider: aiRes.provider,
        model: aiRes.model,
        tokens: {
          prompt: aiRes.promptTokens,
          completion: aiRes.completionTokens,
          total: aiRes.totalTokens,
        },
        costEstimateUsd: aiRes.costEstimateUsd,
        latencyMs: aiRes.latencyMs,
        sanitization: {
          redactionsApplied: redactionCount,
        },
      },
    };
  } catch (err: any) {
    await recordAiAuditLog({
      userId,
      noteId,
      provider: provider.name,
      model: options?.model || 'unknown',
      action: 'summarize',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costEstimateUsd: 0,
      latencyMs: Date.now() - startTime,
      status: err.name || 'error',
      sanitizedPrompt: sanitizedText,
    });
    throw err;
  }
}

export async function askNote(
  userId: string,
  noteId: string,
  question: string,
  options?: { provider?: string; model?: string }
) {
  // 1. Strict RBAC Check
  const allowed = await canAccessNote(userId, noteId, 'read');
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to ask questions about this note.');
  }

  // 2. Fetch Note Content & Organization Context
  const { rows } = await pool.query(
    `SELECT n.id, n.title, n.content, w.org_id
     FROM notes n
     JOIN notebooks nb ON n.notebook_id = nb.id
     JOIN workspaces w ON nb.workspace_id = w.id
     WHERE n.id = $1`,
    [noteId]
  );
  if (rows.length === 0) {
    throw new NotFoundError('Note not found.');
  }
  const note = rows[0];

  // 3. Resolve Organization Effective AI Runtime Config (Requirement A.4)
  const runtimeConfig = await getEffectiveOrgAiRuntimeConfig(note.org_id);

  // 4. Rate Limit Guard
  checkRateLimit(userId);

  // 5. Data Sanitization Pipeline (Both Note and User Question)
  const sanitizedDoc = sanitizePrompt(`Title: ${note.title}\n\nContent:\n${note.content}`);
  const sanitizedQuestion = sanitizePrompt(question);
  const totalRedactions = sanitizedDoc.redactionCount + sanitizedQuestion.redactionCount;

  const prompt = `Document:\n${sanitizedDoc.sanitizedText}\n\nQuestion:\n${sanitizedQuestion.sanitizedText}\n\nPlease answer the question based strictly on the document provided above.`;

  const provider = getAiProvider(options?.provider, runtimeConfig);
  const startTime = Date.now();

  try {
    const aiRes = await withTimeout((signal) =>
      provider.generate(
        {
          prompt,
          systemPrompt: 'You are an enterprise knowledge base assistant. Answer questions accurately based on context.',
          signal,
        },
        options?.model || runtimeConfig.model,
        runtimeConfig
      ),
      runtimeConfig.timeoutMs
    );

    await recordAiAuditLog({
      userId,
      noteId,
      provider: aiRes.provider,
      model: aiRes.model,
      action: 'ask',
      promptTokens: aiRes.promptTokens,
      completionTokens: aiRes.completionTokens,
      totalTokens: aiRes.totalTokens,
      costEstimateUsd: aiRes.costEstimateUsd,
      latencyMs: aiRes.latencyMs,
      status: 'success',
      sanitizedPrompt: prompt,
    });

    return {
      answer: aiRes.text,
      metadata: {
        provider: aiRes.provider,
        model: aiRes.model,
        tokens: {
          prompt: aiRes.promptTokens,
          completion: aiRes.completionTokens,
          total: aiRes.totalTokens,
        },
        costEstimateUsd: aiRes.costEstimateUsd,
        latencyMs: aiRes.latencyMs,
        sanitization: {
          redactionsApplied: totalRedactions,
        },
      },
    };
  } catch (err: any) {
    await recordAiAuditLog({
      userId,
      noteId,
      provider: provider.name,
      model: options?.model || 'unknown',
      action: 'ask',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costEstimateUsd: 0,
      latencyMs: Date.now() - startTime,
      status: err.name || 'error',
      sanitizedPrompt: prompt,
    });
    throw err;
  }
}

export async function getAiAuditLogs(userId: string, limit = 20) {
  const { rows } = await pool.query(
    `SELECT id, note_id, provider, model, action, prompt_tokens, completion_tokens,
            total_tokens, cost_estimate_usd, latency_ms, status, created_at
     FROM ai_audit_logs
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit]
  );

  const statsRes = await pool.query(
    `SELECT 
       COUNT(*) as total_requests,
       COALESCE(SUM(total_tokens), 0) as total_tokens,
       COALESCE(SUM(cost_estimate_usd), 0.000000) as total_cost_usd
     FROM ai_audit_logs
     WHERE user_id = $1`,
    [userId]
  );

  return {
    stats: {
      totalRequests: parseInt(statsRes.rows[0].total_requests, 10),
      totalTokens: parseInt(statsRes.rows[0].total_tokens, 10),
      totalCostUsd: parseFloat(statsRes.rows[0].total_cost_usd),
    },
    logs: rows,
  };
}
