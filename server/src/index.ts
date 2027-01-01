import fs from 'fs';
import { app } from './app';
import { config } from './config';
import { runMigrations } from './db/migrate';
import { pool } from './db';

async function bootstrap() {
  console.log(`[Bootstrap] Starting Zhisu (知序) Server v${config.appVersion} in ${config.nodeEnv} mode...`);
  console.log(`[Bootstrap] Runtime: Node ${process.version} on ${process.platform}/${process.arch}`);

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
  const server = app.listen(config.port, config.host, () => {
    console.log(`[Bootstrap] Server listening on http://${config.host}:${config.port}`);
    console.log(`[Bootstrap] Health check available at http://${config.host}:${config.port}/api/health`);
  });

  // Graceful shutdown for Docker / systemd / Ctrl+C on every platform
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Bootstrap] Received ${signal}, shutting down gracefully...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[Bootstrap] Graceful shutdown timed out, forcing exit.');
      process.exit(1);
    }, 10000);
    forceExitTimer.unref();

    server.close(async () => {
      try {
        await pool.end();
      } catch (err: any) {
        console.error('[Bootstrap] Error while closing PostgreSQL pool:', err.message);
      }
      console.log('[Bootstrap] Shutdown complete.');
      process.exit(0);
    });
    // Stop keeping idle keep-alive sockets open so close() resolves promptly
    server.closeIdleConnections?.();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});
