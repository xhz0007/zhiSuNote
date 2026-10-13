import fs from 'fs';
import { app } from './app';
import { config } from './config';
import { runMigrations } from './db/migrate';

async function bootstrap() {
  console.log(`[Bootstrap] Starting Antigravity Notes Server in ${config.nodeEnv} mode...`);

  // Ensure storage directory exists
  if (!fs.existsSync(config.storage.dir)) {
    fs.mkdirSync(config.storage.dir, { recursive: true });
    console.log(`[Bootstrap] Created storage directory at: ${config.storage.dir}`);
  }

  // Run DB Migrations
  try {
    console.log('[Bootstrap] Checking and applying database migrations...');
    await runMigrations();
    console.log('[Bootstrap] Migrations verified successfully.');
  } catch (err: any) {
    console.error('[Bootstrap] Failed to run database migrations:', err.message);
    process.exit(1);
  }

  // Start HTTP server
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[Bootstrap] Server listening on http://0.0.0.0:${config.port}`);
    console.log(`[Bootstrap] Health check available at http://0.0.0.0:${config.port}/api/health`);
  });
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});
