import { Pool } from 'pg';
import { config } from '../config';

export const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  ssl: config.db.ssl,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[PostgreSQL] Unexpected pool client error:', err.message);
});

export async function checkDbHealth(): Promise<{ status: string; latencyMs: number }> {
  const start = Date.now();
  await pool.query('SELECT 1');
  const latencyMs = Date.now() - start;
  return { status: 'healthy', latencyMs };
}
