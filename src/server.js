import { createServer } from 'node:http';

const JSON_CONTENT_TYPE = { 'content-type': 'application/json; charset=utf-8' };
const SERVICE_NAME = /^[a-z0-9](?:[a-z0-9-]{0,62})$/;
const ISO_8601_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const DEFAULT_THRESHOLDS = Object.freeze({ latencyMs: 500, errorRate: 5 });

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, JSON_CONTENT_TYPE);
  response.end(JSON.stringify(body));
}

function sendError(response, statusCode, code, message, details) {
  sendJson(response, statusCode, {
    error: {
      code,
      message,
      ...(details ? { details } : {})
    }
  });
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) {
      throw new Error('Request body must be 1 MB or smaller.');
    }
  }

  if (!body) return {};
  return JSON.parse(body);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateService(service) {
  if (typeof service !== 'string' || !SERVICE_NAME.test(service)) {
    return 'must be 1–63 lowercase letters, digits, or hyphens, and start with a letter or digit';
  }
}

function validateTimestamp(timestamp) {
  if (typeof timestamp !== 'string' || !ISO_8601_WITH_OFFSET.test(timestamp) || Number.isNaN(Date.parse(timestamp))) {
    return 'must be an ISO-8601 timestamp with a timezone, for example 2026-11-28T08:30:00Z';
  }
}

function validationDetails(entries) {
  return entries
    .filter(([, issue]) => issue)
    .map(([field, issue]) => ({ field, issue }));
}

function round(value) {
  return Number(value.toFixed(2));
}

/**
 * Creates the four-endpoint monitoring API and an isolated in-memory store.
 * Supplying a clock makes the rolling-window summary deterministic in tests.
 */
export function createMonitoringServer({ clock = () => new Date() } = {}) {
  const store = {
    metrics: [],
    thresholds: new Map(),
    alerts: [],
    nextMetricId: 1,
    nextAlertId: 1
  };

  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);

    try {
      // 1. POST /v1/monitoring/metrics
      if (request.method === 'POST' && url.pathname === '/v1/monitoring/metrics') {
        let payload;
        try {
          payload = await readJson(request);
        } catch (error) {
          return sendError(response, 400, 'INVALID_JSON', error instanceof SyntaxError ? 'Request body must be valid JSON.' : error.message);
        }

        if (!payload || Array.isArray(payload) || typeof payload !== 'object') {
          return sendError(response, 400, 'VALIDATION_ERROR', 'Request body must be a JSON object.');
        }

        const details = validationDetails([
          ['service', validateService(payload.service)],
          ['timestamp', validateTimestamp(payload.timestamp)],
          ['latencyMs', !isFiniteNumber(payload.latencyMs) || payload.latencyMs < 0 || payload.latencyMs > 600_000
            ? 'must be a finite number from 0 to 600000' : undefined],
          ['errorRate', !isFiniteNumber(payload.errorRate) || payload.errorRate < 0 || payload.errorRate > 100
            ? 'must be a finite number from 0 to 100' : undefined]
        ]);
        if (details.length) {
          return sendError(response, 400, 'VALIDATION_ERROR', 'One or more fields are invalid.', details);
        }

        const thresholds = store.thresholds.get(payload.service) ?? DEFAULT_THRESHOLDS;
        const breached = payload.latencyMs > thresholds.latencyMs || payload.errorRate > thresholds.errorRate;
        const metric = {
          id: `metric-${store.nextMetricId++}`,
          service: payload.service,
          timestamp: new Date(payload.timestamp).toISOString(),
          latencyMs: payload.latencyMs,
          errorRate: payload.errorRate,
          receivedAt: clock().toISOString()
        };
        store.metrics.push(metric);

        let alert = null;
        if (breached) {
          alert = {
            id: `alert-${store.nextAlertId++}`,
            service: metric.service,
            status: 'open',
            triggeredAt: metric.timestamp,
            breaches: [
              ...(metric.latencyMs > thresholds.latencyMs ? [{ metric: 'latencyMs', observed: metric.latencyMs, threshold: thresholds.latencyMs }] : []),
              ...(metric.errorRate > thresholds.errorRate ? [{ metric: 'errorRate', observed: metric.errorRate, threshold: thresholds.errorRate }] : [])
            ]
          };
          store.alerts.push(alert);
        }

        return sendJson(response, 201, { metric, alert });
      }

      // 2. GET /v1/monitoring/services/:service/summary?windowMinutes=60
      if (request.method === 'GET' && segments.length === 5 && segments[0] === 'v1' && segments[1] === 'monitoring' && segments[2] === 'services' && segments[4] === 'summary') {
        const service = segments[3];
        const windowValue = url.searchParams.get('windowMinutes') ?? '60';
        const windowMinutes = Number(windowValue);
        const details = validationDetails([
          ['service', validateService(service)],
          ['windowMinutes', !Number.isInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 1440
            ? 'must be an integer from 1 to 1440' : undefined]
        ]);
        if (details.length) {
          return sendError(response, 400, 'VALIDATION_ERROR', 'One or more fields are invalid.', details);
        }

        const windowStart = new Date(clock().getTime() - windowMinutes * 60_000);
        const metrics = store.metrics
          .filter((metric) => metric.service === service && new Date(metric.timestamp) >= windowStart)
          .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        if (!metrics.length) {
          return sendError(response, 404, 'NO_DATA', `No metrics for service '${service}' in the requested window.`);
        }

        const latest = metrics.at(-1);
        const openAlerts = store.alerts.filter((alert) => alert.service === service && alert.status === 'open').length;
        return sendJson(response, 200, {
          service,
          window: { minutes: windowMinutes, startsAt: windowStart.toISOString() },
          metrics: {
            sampleCount: metrics.length,
            averageLatencyMs: round(metrics.reduce((sum, metric) => sum + metric.latencyMs, 0) / metrics.length),
            latestErrorRate: latest.errorRate,
            maximumErrorRate: Math.max(...metrics.map((metric) => metric.errorRate))
          },
          thresholds: store.thresholds.get(service) ?? DEFAULT_THRESHOLDS,
          openAlerts
        });
      }

      // 3. PUT /v1/monitoring/services/:service/thresholds
      if (request.method === 'PUT' && segments.length === 5 && segments[0] === 'v1' && segments[1] === 'monitoring' && segments[2] === 'services' && segments[4] === 'thresholds') {
        const service = segments[3];
        let payload;
        try {
          payload = await readJson(request);
        } catch (error) {
          return sendError(response, 400, 'INVALID_JSON', error instanceof SyntaxError ? 'Request body must be valid JSON.' : error.message);
        }
        const details = validationDetails([
          ['service', validateService(service)],
          ['latencyMs', !isFiniteNumber(payload?.latencyMs) || payload.latencyMs <= 0 || payload.latencyMs > 600_000
            ? 'must be a finite number greater than 0 and no more than 600000' : undefined],
          ['errorRate', !isFiniteNumber(payload?.errorRate) || payload.errorRate <= 0 || payload.errorRate > 100
            ? 'must be a finite number greater than 0 and no more than 100' : undefined]
        ]);
        if (details.length) {
          return sendError(response, 400, 'VALIDATION_ERROR', 'One or more fields are invalid.', details);
        }

        const existed = store.thresholds.has(service);
        const thresholds = { latencyMs: payload.latencyMs, errorRate: payload.errorRate };
        store.thresholds.set(service, thresholds);
        return sendJson(response, existed ? 200 : 201, {
          service,
          thresholds,
          updatedAt: clock().toISOString()
        });
      }

      // 4. GET /v1/monitoring/alerts?service=...&status=open
      if (request.method === 'GET' && url.pathname === '/v1/monitoring/alerts') {
        const service = url.searchParams.get('service');
        const status = url.searchParams.get('status') ?? 'open';
        const details = validationDetails([
          ['service', service !== null ? validateService(service) : undefined],
          ['status', !['open', 'closed'].includes(status) ? 'must be open or closed' : undefined]
        ]);
        if (details.length) {
          return sendError(response, 400, 'VALIDATION_ERROR', 'One or more fields are invalid.', details);
        }

        const alerts = store.alerts.filter((alert) => alert.status === status && (service === null || alert.service === service));
        return sendJson(response, 200, { filters: { ...(service ? { service } : {}), status }, alerts });
      }

      return sendError(response, 404, 'NOT_FOUND', 'No endpoint matches this method and path.');
    } catch (error) {
      return sendError(response, 500, 'INTERNAL_ERROR', 'Unexpected server error.');
    }
  });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const port = Number(process.env.PORT ?? 3000);
  createMonitoringServer().listen(port, () => {
    console.log(`Monitoring API listening on http://127.0.0.1:${port}`);
  });
}
