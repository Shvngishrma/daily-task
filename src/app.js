import express from 'express';
import { randomUUID } from 'node:crypto';

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function requestId(req, res, next) {
  // Generate a fresh ID instead of trusting an arbitrary client header.
  req.requestId = randomUUID();
  res.set('X-Request-Id', req.requestId);
  next();
}

function requireJson(req, res, next) {
  if (!req.is('application/json')) {
    return next(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use Content-Type: application/json.'));
  }
  next();
}

function validateAcceptance(req, res, next) {
  const body = req.body;
  if (!idPattern.test(req.params.questionId) ||
      !body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.answerId !== 'string' ||
      !idPattern.test(body.answerId) || body.answerId.length > 64 ||
      req.params.questionId.length > 64) {
    return next(new HttpError(400, 'VALIDATION_ERROR',
      'questionId and answerId must be 1–64 lowercase letters, digits, or single hyphen-separated segments; the JSON body must contain only answerId.'));
  }
  next();
}

/** Creates an isolated demo app; the store resets when the process restarts. */
export function createApp() {
  const app = express();
  const questions = new Map([
    ['question-1', {
      ownerId: 'user-1',
      acceptedAnswerId: null,
      answers: new Map([
        ['answer-1', { moderationStatus: 'published', votes: 4 }],
        ['answer-2', { moderationStatus: 'pending', votes: 2 }]
      ])
    }]
  ]);

  app.use(requestId);
  app.use(express.json({ limit: '16kb' }));

  // Demo identity only: a real service must authenticate and authorize the user.
  app.put('/questions/:questionId/accepted-answer', requireJson, validateAcceptance, (req, res, next) => {
    const question = questions.get(req.params.questionId);
    if (!question) return next(new HttpError(404, 'QUESTION_NOT_FOUND', 'Question not found.'));
    if (req.get('X-Demo-User') !== question.ownerId) {
      return next(new HttpError(403, 'FORBIDDEN', 'Only the question owner can accept an answer.'));
    }
    const answer = question.answers.get(req.body.answerId);
    if (!answer) return next(new HttpError(404, 'ANSWER_NOT_FOUND', 'Answer not found for this question.'));
    if (answer.moderationStatus !== 'published') {
      return next(new HttpError(409, 'ANSWER_NOT_PUBLISHED', 'Only published answers can be accepted.'));
    }

    const alreadyAccepted = question.acceptedAnswerId === req.body.answerId;
    question.acceptedAnswerId = req.body.answerId;
    return res.status(200).json({
      questionId: req.params.questionId,
      acceptedAnswerId: req.body.answerId,
      votes: answer.votes,
      alreadyAccepted,
      requestId: req.requestId
    });
  });

  app.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Route not found.')));

  // Express recognizes an error handler by its four arguments.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred.';
    if (err instanceof HttpError) {
      ({ status, code, message } = err);
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      code = 'INVALID_JSON';
      message = 'Request body must be valid JSON.';
    } else if (err.type === 'entity.too.large') {
      status = 413;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'Request body must be 16 KB or smaller.';
    }
    return res.status(status).json({ error: { code, message, requestId: req.requestId } });
  });

  return app;
}
