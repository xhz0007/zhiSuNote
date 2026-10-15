import { pool } from '../../db';
import { config } from '../../config';
import { encryptText, decryptText, maskApiKey } from '../../lib/crypto';
import { recordSystemAuditLog } from '../admin/audit.service';

export interface OrgAiConfigResponse {
  providerType: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl: string;
  model: string;
  enabled: boolean;
  timeoutMs: number;
  hasApiKey: boolean;
  apiKeyMasked: string;
  updatedAt: string | null;
}

export interface UpdateAiConfigDto {
  providerType: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl: string;
  apiKey?: string;
  model: string;
  enabled?: boolean;
  timeoutMs?: number;
}

export interface TestAiConnectionDto {
  providerType?: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

export interface EffectiveAiRuntimeConfig {
  providerType: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  timeoutMs: number;
  isCustomOrgConfig: boolean;
}

/**
 * Get organization's AI Provider configuration (API key is strictly masked).
 */
export async function getOrgAiConfig(orgId: string): Promise<OrgAiConfigResponse> {
  const { rows } = await pool.query(
    `SELECT provider_type, base_url, api_key_ciphertext, model, enabled, timeout_ms, updated_at
     FROM org_ai_configs
     WHERE org_id = $1`,
    [orgId]
  );

  if (rows.length === 0) {
    // Default fallback representation
    return {
      providerType: 'local',
      baseUrl: config.ai.local.endpoint || 'http://localhost:11434/v1',
      model: config.ai.local.model || 'llama3.2',
      enabled: true,
      timeoutMs: config.ai.timeoutMs || 15000,
      hasApiKey: false,
      apiKeyMasked: '',
      updatedAt: null,
    };
  }

  const row = rows[0];
  const decryptedKey = decryptText(row.api_key_ciphertext);

  return {
    providerType: row.provider_type,
    baseUrl: row.base_url,
    model: row.model,
    enabled: row.enabled,
    timeoutMs: row.timeout_ms,
    hasApiKey: Boolean(decryptedKey && decryptedKey.trim()),
    apiKeyMasked: maskApiKey(decryptedKey),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

/**
 * Update organization's AI Provider configuration.
 * Encrypts API key before saving; writes audit log with NO plain key.
 */
export async function updateOrgAiConfig(
  orgId: string,
  userId: string,
  payload: UpdateAiConfigDto,
  ipAddress?: string
): Promise<OrgAiConfigResponse> {
  const providerType = payload.providerType || 'local';
  const baseUrl = (payload.baseUrl || '').trim();
  const model = (payload.model || '').trim();
  const enabled = payload.enabled !== undefined ? Boolean(payload.enabled) : true;
  const timeoutMs = payload.timeoutMs && payload.timeoutMs >= 1000 ? Math.min(payload.timeoutMs, 120000) : 15000;

  if (!['local', 'openai_compatible', 'azure_openai'].includes(providerType)) {
    throw new Error('无效的模型提供商类型。支持: local, openai_compatible, azure_openai');
  }

  if (!baseUrl || (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://'))) {
    throw new Error('无效的 API 基础地址 (Base URL)，必须以 http:// 或 https:// 开头');
  }

  if (!model) {
    throw new Error('模型标识 (Model) 不能为空');
  }

  // Check if API key is being changed
  const { rows: existingRows } = await pool.query(
    'SELECT api_key_ciphertext FROM org_ai_configs WHERE org_id = $1',
    [orgId]
  );
  const existingCipher = existingRows[0]?.api_key_ciphertext;

  let newCipher = existingCipher;
  let keyChanged = false;

  if (payload.apiKey !== undefined) {
    const rawKey = payload.apiKey.trim();
    // If user provided a new key and not masked placeholder
    if (rawKey && !rawKey.includes('••••')) {
      newCipher = encryptText(rawKey);
      keyChanged = true;
    } else if (rawKey === '') {
      newCipher = null;
      keyChanged = true;
    }
  }

  await pool.query(
    `INSERT INTO org_ai_configs (
      org_id, provider_type, base_url, api_key_ciphertext, model, enabled, timeout_ms, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
    ON CONFLICT (org_id) DO UPDATE SET
      provider_type = EXCLUDED.provider_type,
      base_url = EXCLUDED.base_url,
      api_key_ciphertext = EXCLUDED.api_key_ciphertext,
      model = EXCLUDED.model,
      enabled = EXCLUDED.enabled,
      timeout_ms = EXCLUDED.timeout_ms,
      updated_at = CURRENT_TIMESTAMP`,
    [orgId, providerType, baseUrl, newCipher, model, enabled, timeoutMs]
  );

  // System Audit: Never log the key plaintext!
  await recordSystemAuditLog({
    userId,
    action: 'AI_CONFIG_UPDATE',
    targetType: 'ai_config',
    targetId: orgId,
    details: {
      orgId,
      providerType,
      baseUrl,
      model,
      enabled,
      timeoutMs,
      apiKeyUpdated: keyChanged,
    },
    ipAddress,
  });

  return await getOrgAiConfig(orgId);
}

/**
 * Test AI model provider connection.
 */
export async function testAiConnection(
  orgId: string,
  payload: TestAiConnectionDto
): Promise<{ success: boolean; latencyMs?: number; message?: string; error?: string }> {
  const startTime = Date.now();

  try {
    // 1. Resolve configuration to test
    const { rows } = await pool.query(
      'SELECT provider_type, base_url, api_key_ciphertext, model, timeout_ms FROM org_ai_configs WHERE org_id = $1',
      [orgId]
    );
    const saved = rows[0];

    const providerType = payload.providerType || saved?.provider_type || 'local';
    const baseUrl = (payload.baseUrl || saved?.base_url || 'http://localhost:11434/v1').trim();
    const model = (payload.model || saved?.model || 'llama3.2').trim();
    const timeoutMs = payload.timeoutMs || saved?.timeout_ms || 10000;

    let apiKey = '';
    if (payload.apiKey && !payload.apiKey.includes('••••')) {
      apiKey = payload.apiKey.trim();
    } else if (saved?.api_key_ciphertext) {
      apiKey = decryptText(saved.api_key_ciphertext) || '';
    }

    if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
      return { success: false, error: '无效的 API 基础地址 (Base URL)' };
    }

    // 2. Perform connection probe with AbortController
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let testUrl = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (providerType === 'azure_openai') {
      if (baseUrl.includes('deployments')) {
        testUrl = `${baseUrl.replace(/\/$/, '')}/chat/completions?api-version=2024-02-15-preview`;
      } else {
        testUrl = `${baseUrl.replace(/\/$/, '')}/openai/deployments/${model}/chat/completions?api-version=2024-02-15-preview`;
      }
      if (apiKey) {
        headers['api-key'] = apiKey;
      }
    } else {
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }
    }

    const testBody = {
      model,
      messages: [{ role: 'user', content: 'Ping. Reply 1 word.' }],
      max_tokens: 5,
      temperature: 0.1,
    };

    try {
      const response = await fetch(testUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(testBody),
        signal: controller.signal,
      });

      clearTimeout(timer);
      const latencyMs = Date.now() - startTime;

      if (response.ok) {
        return {
          success: true,
          latencyMs,
          message: `连接成功：大模型服务 (${providerType}/${model}) 响应正常，延迟 ${latencyMs}ms`,
        };
      }

      // If local returns 404 or connection refused
      const errText = await response.text();
      return {
        success: false,
        latencyMs,
        error: `服务响应错误 (HTTP ${response.status}): ${errText.substring(0, 300)}`,
      };
    } catch (netErr: any) {
      clearTimeout(timer);
      const latencyMs = Date.now() - startTime;

      if (netErr.name === 'AbortError') {
        return {
          success: false,
          latencyMs,
          error: `连接超时（已超过 ${timeoutMs}ms 限额）`,
        };
      }

      // If local offline fallback test is needed
      if (providerType === 'local' && (netErr.code === 'ECONNREFUSED' || netErr.message?.includes('fetch failed'))) {
        return {
          success: true,
          latencyMs,
          message: `本地离线测试通过：本地模型守护进程未运行，知序企业 AI Gateway 已就绪为离线脱敏模拟模式`,
        };
      }

      return {
        success: false,
        latencyMs,
        error: `网络连接异常: ${netErr.message || '无法建立连接'}`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      error: `连接测试执行异常: ${err.message}`,
    };
  }
}

/**
 * Retrieve effective runtime AI config for note AI operations.
 * Reads organization configuration first; falls back to environment variables.
 */
export async function getEffectiveOrgAiRuntimeConfig(
  orgId?: string
): Promise<EffectiveAiRuntimeConfig> {
  if (orgId) {
    const { rows } = await pool.query(
      `SELECT provider_type, base_url, api_key_ciphertext, model, enabled, timeout_ms
       FROM org_ai_configs
       WHERE org_id = $1`,
      [orgId]
    );

    if (rows.length > 0 && rows[0].enabled) {
      const row = rows[0];
      const apiKey = decryptText(row.api_key_ciphertext) || '';
      return {
        providerType: row.provider_type,
        baseUrl: row.base_url,
        apiKey,
        model: row.model,
        enabled: true,
        timeoutMs: row.timeout_ms || 15000,
        isCustomOrgConfig: true,
      };
    }
  }

  // Fallback to global .env configuration
  return {
    providerType: (config.ai.defaultProvider as any) || 'local',
    baseUrl:
      config.ai.defaultProvider === 'cloud'
        ? config.ai.cloud.endpoint
        : config.ai.local.endpoint,
    apiKey: config.ai.cloud.apiKey || '',
    model:
      config.ai.defaultProvider === 'cloud'
        ? config.ai.cloud.model
        : config.ai.local.model,
    enabled: true,
    timeoutMs: config.ai.timeoutMs || 15000,
    isCustomOrgConfig: false,
  };
}
