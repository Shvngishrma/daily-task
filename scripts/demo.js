import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const server = createApp().listen(0, '127.0.0.1');
await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
const url = `http://127.0.0.1:${server.address().port}/questions/question-1/accepted-answer`;
const samples = [
  ['Valid: accept a published answer', '{"answerId":"answer-1"}', 200, null],
  ['Invalid: empty answerId', '{"answerId":""}', 400, 'VALIDATION_ERROR'],
  ['Invalid: malformed JSON', '{"answerId":', 400, 'INVALID_JSON'],
  ['Edge case: answer awaiting moderation', '{"answerId":"answer-2"}', 409, 'ANSWER_NOT_PUBLISHED'],
  ['Repeat acceptance: idempotent PUT', '{"answerId":"answer-1"}', 200, null]
];

try {
  for (const [label, body, status, code] of samples) {
    const response = await fetch(url, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Demo-User': 'user-1' }, body
    });
    const result = await response.json();
    assert.equal(response.status, status);
    if (code) assert.equal(result.error.code, code);
    if (label.startsWith('Repeat')) assert.equal(result.alreadyAccepted, true);
    console.log(`\n${label}\nPUT /questions/question-1/accepted-answer\nRequest: ${body}\nStatus: ${response.status}\nX-Request-Id: ${response.headers.get('x-request-id')}\nResponse: ${JSON.stringify(result)}`);
  }
} finally {
  await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
}
