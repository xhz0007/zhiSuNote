import { pool } from '../../db';
import { logger } from '../../lib/logger';

const auditLogger = logger.child({ component: 'audit' });

export interface DownloadLogParams {
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  noteId?: string | null;
  attachmentId?: string | null;
  resourceType: 'attachment' | 'note_markdown' | 'note_zip' | 'notebook_zip' | 'batch_notes_zip';
  resourceName: string;
  byteSize?: number;
  ipAddress?: string | null;
  status: 'success' | 'limit_exceeded' | 'permission_denied';
  reason?: string | null;
}

export async function recordDownloadLog(params: DownloadLogParams) {
  try {
    await pool.query(
      `INSERT INTO download_logs 
       (user_id, user_email, user_name, note_id, attachment_id, resource_type, resource_name, byte_size, ip_address, status, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        params.userId || null,
        params.userEmail || null,
        params.userName || null,
        params.noteId || null,
        params.attachmentId || null,
        params.resourceType,
        params.resourceName,
        params.byteSize || 0,
        params.ipAddress || null,
        params.status,
        params.reason || null,
      ]
    );
  } catch (err: any) {
    auditLogger.error('download_log_failed', { error: err?.message || String(err), resourceType: params.resourceType });
  }
}

export interface SystemAuditParams {
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  details?: any;
  ipAddress?: string | null;
}

export async function recordSystemAuditLog(params: SystemAuditParams) {
  try {
    await pool.query(
      `INSERT INTO system_audit_logs 
       (user_id, user_email, user_name, action, target_type, target_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        params.userId || null,
        params.userEmail || null,
        params.userName || null,
        params.action,
        params.targetType || null,
        params.targetId || null,
        params.details ? JSON.stringify(params.details) : '{}',
        params.ipAddress || null,
      ]
    );
  } catch (err: any) {
    // Audit writes must never break the request; log structured and continue
    auditLogger.error('system_audit_log_failed', { error: err?.message || String(err), action: params.action });
  }
}
