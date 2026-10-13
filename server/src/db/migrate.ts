import fs from 'fs';
import path from 'path';
import { pool } from './index';

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    console.log('[Migration] Ensuring _schema_migrations table exists...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS _schema_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    let migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) {
      const fallback = path.resolve(__dirname, '../../src/db/migrations');
      if (fs.existsSync(fallback)) {
        migrationsDir = fallback;
      }
    }

    if (!fs.existsSync(migrationsDir)) {
      console.log('[Migration] No migrations directory found at:', migrationsDir);
      return;
    }

    const files = fs.readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const { rows } = await client.query(
        'SELECT id FROM _schema_migrations WHERE name = $1',
        [file]
      );

      if (rows.length === 0) {
        console.log(`[Migration] Applying migration: ${file}...`);
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            'INSERT INTO _schema_migrations (name) VALUES ($1)',
            [file]
          );
          await client.query('COMMIT');
          console.log(`[Migration] Successfully applied: ${file}`);
        } catch (err) {
          await client.query('ROLLBACK');
          console.error(`[Migration] Failed applying ${file}:`, err);
          throw err;
        }
      } else {
        console.log(`[Migration] Already applied: ${file}`);
      }
    }
  } finally {
    client.release();
  }
}

// Allow CLI execution: tsx src/db/migrate.ts
if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('[Migration] Migration process complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Migration] Migration failed:', err);
      process.exit(1);
    });
}
