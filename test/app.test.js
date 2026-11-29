import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';

async function withServer(run) {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const url = `http://127.0.0.1:${server.address().port}/questions/question-1/accepted-answer`;
  const send = (body, options = {}) => fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Demo-User': 'user-1', ...options.headers },
    body,
  });
  try { await run(send); } finally { await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve())); }
}

test('accepts a published answer and repeats idempotently with fresh request IDs', async () => {
  await withServer(async send => {
    const first = await send('{"answerId":"answer-1"}');
    const body = await first.json();
    assert.equal(first.status, 200);
    assert.deepEqual({ accepted: body.acceptedAnswerId, votes: body.votes, repeated: body.alreadyAccepted },
      { accepted: 'answer-1', votes: 4, repeated: false });
    assert.equal(first.headers.get('x-request-id'), body.requestId);
    const repeat = await send('{"answerId":"answer-1"}');
    const repeated = await repeat.json();
    assert.equal(repeat.status, 200);
    assert.equal(repeated.alreadyAccepted, true);
    assert.notEqual(repeated.requestId, body.requestId);
  });
});

test('rejects invalid body and malformed JSON through the centralized handler', async () => {
  await withServer(async send => {
    for (const [body, code] of [['{"answerId":""}', 'VALIDATION_ERROR'], ['{"answerId":', 'INVALID_JSON']]) {
      const response = await send(body);
      const result = await response.json();
      assert.equal(response.status, 400);
      assert.equal(result.error.code, code);
      assert.equal(response.headers.get('x-request-id'), result.error.requestId);
    }
  });
});

test('cannot accept a pending answer and a non-owner cannot accept one', async () => {
  await withServer(async send => {
    const pending = await send('{"answerId":"answer-2"}');
    assert.equal(pending.status, 409);
    assert.equal((await pending.json()).error.code, 'ANSWER_NOT_PUBLISHED');
    const forbidden = await send('{"answerId":"answer-1"}', { headers: { 'X-Demo-User': 'user-2' } });
    assert.equal(forbidden.status, 403);
    assert.equal((await forbidden.json()).error.code, 'FORBIDDEN');
    const valid = await send('{"answerId":"answer-1"}');
    assert.equal((await valid.json()).alreadyAccepted, false, 'failed requests must not change accepted answer');
  });
});
