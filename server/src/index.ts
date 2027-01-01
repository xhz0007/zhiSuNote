import fs from 'fs';
import { app } from './app';
import { config, validateEnv } from './config';
import { runMigrations } from './db/migrate';
import { pool } from './db';
import { logger } from './lib/logger';

const bootstrapLogger = logger.child({ component: 'bootstrap' });

function describeError(err: any): string {
  if (!err) return 'Unknown error';
  if (err instanceof AggregateError && Array.isArray(err.errors) && err.errors.length > 0) {
    return err.errors.map((inner: any) => inner?.message || String(inner)).join('; ');
  }
  return err.message || String(err);
}

async function bootstrap() {
  // 1. Validate configuration before doing any work (fail fast, fail loud)
  const { errors, warnings } = validateEnv(process.env);
  for (const warning of warnings) {
    bootstrapLogger.warn('config_warning', { key: warning.key, message: warning.message });
  }
  if (errors.length > 0) {
    for (const error of errors) {
      bootstrapLogger.error('config_error', { key: error.key, message: error.message });
    }
    bootstrapLogger.error('startup_aborted', { reason: 'invalid_configuration', errors: errors.length });
    process.exit(1);
  }

  bootstrapLogger.info('starting', {
    version: config.appVersion,
    env: config.nodeEnv,
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    port: config.port,
    host: config.host,
    logFormat: config.log.format,
  });

  // 2. Ensure storage directory exists
  try {
    if (!fs.existsSync(config.storage.dir)) {
      fs.mkdirSync(config.storage.dir, { recursive: true });
      bootstrapLogger.info('storage_directory_created', { dir: config.storage.dir });
    }
  } catch (err: any) {
    bootstrapLogger.error('storage_directory_failed', { dir: config.storage.dir, error: describeError(err) });
    process.exit(1);
  }

  // 3. Run database migrations (advisory-locked and checksum verified)
  try {
    bootstrapLogger.info('migrations_checking');
    await runMigrations();
  } catch (err: any) {
    bootstrapLogger.error('migrations_failed', { error: describeError(err) });
    process.exit(1);
  }

  // 4. Start HTTP server with explicit transport timeouts
  const server = app.listen(config.port, config.host, () => {
    bootstrapLogger.info('listening', {
      url: `http://${config.host}:${config.port}`,
      health: `http://${config.host}:${config.port}/api/health`,
    });
  });
  server.keepAliveTimeout = config.http.keepAliveTimeoutMs;
  server.headersTimeout = config.http.keepAliveTimeoutMs + 1000;
  server.requestTimeout = config.http.serverRequestTimeoutMs;

  // 5. Graceful shutdown for Docker / systemd / Ctrl+C on every platform
  let shuttingDown = false;
  const shutdown = (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    bootstrapLogger.info('shutting_down', { signal });

    const forceExitTimer = setTimeout(() => {
      bootstrapLogger.error('shutdown_timeout_forcing_exit', { timeoutMs: 10000 });
      process.exit(1);
    }, 10000);
    forceExitTimer.unref();

    server.close(async () => {
      try {
        await pool.end();
      } catch (err: any) {
        bootstrapLogger.error('pool_close_failed', { error: describeError(err) });
      }
      bootstrapLogger.info('shutdown_complete');
      process.exit(exitCode);
    });
    // Stop keeping idle keep-alive sockets open so close() resolves promptly
    server.closeIdleConnections?.();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    bootstrapLogger.error('unhandled_rejection', reason instanceof Error ? reason : { reason: String(reason) });
  });

  process.on('uncaughtException', (err) => {
    bootstrapLogger.error('uncaught_exception', err);
    shutdown('uncaughtException', 1);
  });
}

bootstrap().catch((err) => {
  bootstrapLogger.error('fatal_startup_error', err);
  process.exit(1);
});
