# Day 4 — Express middleware and validation

This prototype supports a community Q&A platform where a question owner selects an accepted answer. Seeded `question-1` belongs to `user-1`; `answer-1` is published with 4 votes, while `answer-2` has 2 votes and is awaiting moderation. Votes provide context but do not determine which answer is accepted.

## Run and verify

From this directory, in a terminal with Node.js 18 or newer:

```bash
npm install
npm test
npm run demo
```

The demo starts an isolated local server, makes real HTTP requests and checks their responses. Its captured output is in [evidence/demo-output.txt](evidence/demo-output.txt). Request IDs and the temporary port vary on each run. You can also run `npm start` and send this request from another terminal:

```bash
curl -i -X PUT http://127.0.0.1:3000/questions/question-1/accepted-answer \
  -H 'Content-Type: application/json' -H 'X-Demo-User: user-1' \
  --data '{"answerId":"answer-1"}'
```

## Compact implementation note

`PUT /questions/:questionId/accepted-answer` validates the question ID and a JSON object containing only `answerId`. A custom middleware generates a fresh request ID and includes it in both the `X-Request-Id` response header and JSON body, even if parsing or validation fails. A four-argument error middleware centralizes safe JSON errors for invalid input, malformed JSON, oversized payloads, authorization failures and missing resources. Unknown errors produce a generic `500` without exposing internal details.

| Situation | Response |
| --- | --- |
| Published answer selected by owner | `200` with accepted ID and votes |
| Invalid ID or malformed JSON | `400` with `VALIDATION_ERROR` or `INVALID_JSON` |
| Another user attempts the action | `403 FORBIDDEN` |
| Question or answer not found | `404` |
| Answer awaiting moderation | `409 ANSWER_NOT_PUBLISHED` |

**Edge case:** a pending answer cannot be accepted, even if it has votes. The failed request leaves the previous accepted answer unchanged. Selecting the same published answer again is idempotent: it returns `200` with `alreadyAccepted: true` and does not create a second acceptance.

**Prototype limits:** storage is in memory and resets at restart. `X-Demo-User` is a spoofable demo identity, not authentication; a real service needs authenticated identity, authorization, durable storage and concurrency-safe updates. This example does not implement voting or moderation endpoints. It intentionally demonstrates how moderation state and existing votes affect the acceptance route.
