import { Pool } from 'pg';
import { config } from '../config';
import { logger } from '../lib/logger';

const dbLogger = logger.child({ component: 'postgres' });

export const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  ssl: config.db.ssl,
  application_name: 'zhisu-server',
  max: config.db.poolMax,
  idleTimeoutMillis: config.db.idleTimeoutMs,
  connectionTimeoutMillis: config.db.connectionTimeoutMs,
  statement_timeout: config.db.statementTimeoutMs,
});

pool.on('error', (err) => {
  dbLogger.error('pool_client_error', { error: err.message });
});

export interface PoolStats {
  totalCount: number;
  idleCount: number;
  waitingCount: number;
}

export function getPoolStats(): PoolStats {
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
}

export async function checkDbHealth(): Promise<{ status: string; latencyMs: number }> {
  const start = Date.now();
  await pool.query('SELECT 1');
  const latencyMs = Date.now() - start;
  return { status: 'healthy', latencyMs };
}
