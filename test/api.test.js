import assert from 'node:assert/strict';
import test from 'node:test';
import { createMonitoringServer } from '../src/server.js';

async function withApi(run) {
  const clock = () => new Date('2026-11-28T10:00:00Z');
  const server = createMonitoringServer({ clock });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const request = async (path, options = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    return { status: response.status, body: await response.json() };
  };

  try {
    await run(request);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('creates thresholds, summarizes metrics, and returns the generated alert', async () => {
  await withApi(async (request) => {
    const thresholds = await request('/v1/monitoring/services/checkout-api/thresholds', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ latencyMs: 250, errorRate: 2 })
    });
    assert.equal(thresholds.status, 201);

    const equalToThreshold = await request('/v1/monitoring/metrics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ service: 'checkout-api', timestamp: '2026-11-28T09:59:30Z', latencyMs: 250, errorRate: 2 })
    });
    assert.equal(equalToThreshold.status, 201);
    assert.equal(equalToThreshold.body.alert, null, 'values equal to a threshold must not alert');

    const breach = await request('/v1/monitoring/metrics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ service: 'checkout-api', timestamp: '2026-11-28T09:59:45Z', latencyMs: 251, errorRate: 1.5 })
    });
    assert.equal(breach.status, 201);
    assert.deepEqual(breach.body.alert.breaches, [{ metric: 'latencyMs', observed: 251, threshold: 250 }]);

    const summary = await request('/v1/monitoring/services/checkout-api/summary?windowMinutes=60');
    assert.equal(summary.status, 200);
    assert.deepEqual(summary.body.metrics, { sampleCount: 2, averageLatencyMs: 250.5, latestErrorRate: 1.5, maximumErrorRate: 2 });
    assert.equal(summary.body.openAlerts, 1);

    const alerts = await request('/v1/monitoring/alerts?service=checkout-api&status=open');
    assert.equal(alerts.status, 200);
    assert.equal(alerts.body.alerts.length, 1);
  });
});

test('returns the documented validation error for an invalid metric', async () => {
  await withApi(async (request) => {
    const response = await request('/v1/monitoring/metrics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ service: 'Checkout API', timestamp: 'not-a-date', latencyMs: -1, errorRate: 101 })
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    assert.equal(response.body.error.details.length, 4);
  });
});
