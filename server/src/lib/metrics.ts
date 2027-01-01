import crypto from 'crypto';
import { Request, Response } from 'express';
import { config } from '../config';
import { getPoolStats } from '../db';

/**
 * Dependency-free Prometheus metrics registry.
 * Keeps cardinality bounded by labelling on method + route template + status code.
 */

const DURATION_BUCKETS_SECONDS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

const requestCounts = new Map<string, number>();
const durationStats = new Map<string, { buckets: number[]; sum: number; count: number }>();
let inflightRequests = 0;

function escapeLabel(value: string): string {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export function incInflight(): void {
  inflightRequests += 1;
}

export function decInflight(): void {
  inflightRequests = Math.max(0, inflightRequests - 1);
}

export function observeHttpRequest(params: {
  method: string;
  route: string;
  statusCode: number;
  durationMs: number;
}): void {
  const method = String(params.method || 'GET').toUpperCase();
  const route = params.route || 'unmatched';
  const status = String(params.statusCode || 0);

  const counterKey = `${method}|${route}|${status}`;
  requestCounts.set(counterKey, (requestCounts.get(counterKey) || 0) + 1);

  const statKey = `${method}|${route}`;
  let stats = durationStats.get(statKey);
  if (!stats) {
    stats = { buckets: new Array(DURATION_BUCKETS_SECONDS.length).fill(0), sum: 0, count: 0 };
    durationStats.set(statKey, stats);
  }
  const seconds = Math.max(0, params.durationMs) / 1000;
  stats.count += 1;
  stats.sum += seconds;
  for (let i = 0; i < DURATION_BUCKETS_SECONDS.length; i += 1) {
    // Prometheus histograms are cumulative: every bucket whose upper bound covers the observation
    if (seconds <= DURATION_BUCKETS_SECONDS[i]) stats.buckets[i] += 1;
  }
}

export function resetMetrics(): void {
  requestCounts.clear();
  durationStats.clear();
  inflightRequests = 0;
}

/** Renders all metrics in Prometheus text exposition format (version 0.0.4). */
export function renderMetrics(): string {
  const lines: string[] = [];

  lines.push('# HELP zhisu_build_info Build and runtime information of the Zhisu server.');
  lines.push('# TYPE zhisu_build_info gauge');
  lines.push(
    `zhisu_build_info{version="${escapeLabel(config.appVersion)}",node="${escapeLabel(process.version)}",platform="${escapeLabel(
      process.platform
    )}",arch="${escapeLabel(process.arch)}"} 1`
  );

  lines.push('# HELP zhisu_process_uptime_seconds Process uptime in seconds.');
  lines.push('# TYPE zhisu_process_uptime_seconds gauge');
  lines.push(`zhisu_process_uptime_seconds ${process.uptime().toFixed(3)}`);

  const memory = process.memoryUsage();
  lines.push('# HELP zhisu_process_resident_memory_bytes Resident set size in bytes.');
  lines.push('# TYPE zhisu_process_resident_memory_bytes gauge');
  lines.push(`zhisu_process_resident_memory_bytes ${memory.rss}`);
  lines.push('# HELP zhisu_process_heap_used_bytes V8 heap used in bytes.');
  lines.push('# TYPE zhisu_process_heap_used_bytes gauge');
  lines.push(`zhisu_process_heap_used_bytes ${memory.heapUsed}`);

  lines.push('# HELP zhisu_http_inflight_requests Current number of in-flight HTTP requests.');
  lines.push('# TYPE zhisu_http_inflight_requests gauge');
  lines.push(`zhisu_http_inflight_requests ${inflightRequests}`);

  lines.push('# HELP zhisu_http_requests_total Total HTTP requests by method, route and status code.');
  lines.push('# TYPE zhisu_http_requests_total counter');
  for (const key of [...requestCounts.keys()].sort()) {
    const [method, route, status] = key.split('|');
    lines.push(
      `zhisu_http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${escapeLabel(status)}"} ${
        requestCounts.get(key) || 0
      }`
    );
  }

  lines.push('# HELP zhisu_http_request_duration_seconds HTTP request latency in seconds.');
  lines.push('# TYPE zhisu_http_request_duration_seconds histogram');
  for (const key of [...durationStats.keys()].sort()) {
    const [method, route] = key.split('|');
    const stats = durationStats.get(key);
    if (!stats) continue;
    const base = `method="${escapeLabel(method)}",route="${escapeLabel(route)}"`;
    DURATION_BUCKETS_SECONDS.forEach((bound, index) => {
      lines.push(`zhisu_http_request_duration_seconds_bucket{${base},le="${bound}"} ${stats.buckets[index]}`);
    });
    lines.push(`zhisu_http_request_duration_seconds_bucket{${base},le="+Inf"} ${stats.count}`);
    lines.push(`zhisu_http_request_duration_seconds_sum{${base}} ${stats.sum.toFixed(6)}`);
    lines.push(`zhisu_http_request_duration_seconds_count{${base}} ${stats.count}`);
  }

  try {
    const pool = getPoolStats();
    lines.push('# HELP zhisu_db_pool_clients PostgreSQL pool clients by state.');
    lines.push('# TYPE zhisu_db_pool_clients gauge');
    lines.push(`zhisu_db_pool_clients{state="total"} ${pool.totalCount}`);
    lines.push(`zhisu_db_pool_clients{state="idle"} ${pool.idleCount}`);
    lines.push(`zhisu_db_pool_clients{state="waiting"} ${pool.waitingCount}`);
  } catch {
    // Database module not initialised (e.g. isolated tooling) - skip pool metrics
  }

  return lines.join('\n') + '\n';
}

/**
 * Builds the /api/metrics handler.
 * The endpoint is disabled (404) unless METRICS_TOKEN is configured, and then
 * requires `Authorization: Bearer <METRICS_TOKEN>` with a constant-time compare.
 */
export function createMetricsHandler(token: string) {
  const enabled = Boolean(token && token.trim());
  const expectedDigest = Buffer.from(crypto.createHash('sha256').update(token || '').digest());

  return function metricsHandler(req: Request, res: Response) {
    if (!enabled) {
      return res.status(404).json({
        error: 'Metrics endpoint is disabled. Set METRICS_TOKEN to enable it.',
        code: 'METRICS_DISABLED',
        requestId: req.id,
      });
    }

    const header = String(req.headers.authorization || '');
    const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const actualDigest = Buffer.from(crypto.createHash('sha256').update(provided).digest());
    if (!provided || !crypto.timingSafeEqual(expectedDigest, actualDigest)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="zhisu-metrics"');
      return res.status(401).json({
        error: 'Metrics authentication required',
        code: 'METRICS_UNAUTHORIZED',
        requestId: req.id,
      });
    }

    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(renderMetrics());
  };
}
