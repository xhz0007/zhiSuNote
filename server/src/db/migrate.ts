import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pool } from './index';
import { logger } from '../lib/logger';

const migrationLogger = logger.child({ component: 'migration' });

// Arbitrary but fixed advisory lock key: serialises concurrent app instances
const MIGRATION_LOCK_KEY = 727274001;

interface AppliedMigration {
  name: string;
  checksum: string | null;
}

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    // Long running data migrations (e.g. index builds) must not hit the API statement timeout
    await client.query('SET statement_timeout = 0');
    // Serialise migrations across multiple replicas starting simultaneously
    await client.query('SELECT pg_advisory_lock($1::bigint)', [MIGRATION_LOCK_KEY]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS _schema_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    // Checksums detect applied migration files that were modified afterwards
    await client.query('ALTER TABLE _schema_migrations ADD COLUMN IF NOT EXISTS checksum VARCHAR(64)');

    let migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) {
      const fallback = path.resolve(__dirname, '../../src/db/migrations');
      if (fs.existsSync(fallback)) {
        migrationsDir = fallback;
      }
    }

    if (!fs.existsSync(migrationsDir)) {
      migrationLogger.warn('migrations_directory_missing', { migrationsDir });
      return;
    }

    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    let appliedCount = 0;

    for (const file of files) {
      const { rows } = await client.query<AppliedMigration>(
        'SELECT name, checksum FROM _schema_migrations WHERE name = $1',
        [file]
      );

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');

      if (rows.length === 0) {
        migrationLogger.info('applying', { file });
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO _schema_migrations (name, checksum) VALUES ($1, $2)', [file, checksum]);
          await client.query('COMMIT');
          appliedCount += 1;
          migrationLogger.info('applied', { file });
        } catch (err: any) {
          await client.query('ROLLBACK');
          migrationLogger.error('failed', { file, error: err?.message || String(err) });
          throw err;
        }
      } else if (rows[0].checksum && rows[0].checksum !== checksum) {
        // The schema may differ from what the code expects - refuse to continue
        throw new Error(
          `Migration file "${file}" was modified after being applied (checksum mismatch). ` +
            'Create a new migration instead of editing an applied one.'
        );
      } else if (!rows[0].checksum) {
        // Backfill checksums for databases migrated by older versions
        await client.query('UPDATE _schema_migrations SET checksum = $1 WHERE name = $2', [checksum, file]);
      }
    }

    migrationLogger.info('complete', { total: files.length, applied: appliedCount });
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1::bigint)', [MIGRATION_LOCK_KEY]);
    } catch {
      // Connection may already be broken; lock is released when the session ends
    }
    client.release();
  }
}

// Allow CLI execution: tsx src/db/migrate.ts
if (require.main === module) {
  runMigrations()
    .then(() => {
      migrationLogger.info('cli_complete');
      process.exit(0);
    })
    .catch((err) => {
      migrationLogger.error('cli_failed', err);
      process.exit(1);
    });
}
