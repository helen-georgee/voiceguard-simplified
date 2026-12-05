import test from 'node:test';
import assert from 'node:assert/strict';
import { auditTranscript, calculateScore, SAMPLE_TRANSCRIPT } from '../api/services.js';
import { sanitizeValue } from '../api/middleware/security.js';
import { AppError, errorHandler } from '../api/middleware/error.js';

test('calculateScore computes weighted score and LOW/MEDIUM/HIGH risk', () => {
  const low = calculateScore([
    { points: 10, is_critical_fail: false, ai_status: 'PASSED' },
    { points: 10, is_critical_fail: false, ai_status: 'PASSED' },
  ]);
  assert.equal(low.score, 100);
  assert.equal(low.riskLevel, 'LOW');

  const med = calculateScore([
    { points: 70, is_critical_fail: false, ai_status: 'PASSED' },
    { points: 30, is_critical_fail: false, ai_status: 'FAILED' },
  ]);
  assert.equal(med.score, 70);
  assert.equal(med.riskLevel, 'MEDIUM');
});

test('calculateScore forces HIGH risk and automatic fail when critical rule fails', () => {
  const res = calculateScore([
    { points: 90, is_critical_fail: false, ai_status: 'PASSED' },
    { points: 10, is_critical_fail: true, ai_status: 'FAILED' },
  ]);
  assert.equal(res.score, 90);
  assert.equal(res.isAutomaticFail, true);
  assert.equal(res.riskLevel, 'HIGH');
});

test('calculateScore prioritizes manual override_status over ai_status', () => {
  const res = calculateScore([
    { points: 10, is_critical_fail: true, ai_status: 'FAILED', override_status: 'PASSED' },
  ]);
  assert.equal(res.score, 100);
  assert.equal(res.isAutomaticFail, false);
  assert.equal(res.riskLevel, 'LOW');
});

test('auditTranscript performs case-insensitive phrase matching fallback', async () => {
  delete process.env.OPENROUTER_API_KEY;
  const rules = [
    { id: 'r1', name: 'Greeting', required_phrase: 'NAME IS' },
    { id: 'r2', name: 'Missing', required_phrase: 'account number' },
  ];
  const results = await auditTranscript(SAMPLE_TRANSCRIPT.fullText, rules);
  assert.equal(results[0].status, 'PASSED');
  assert.equal(results[1].status, 'FAILED');
});

test('sanitizeValue strips nested HTML and script tags recursively', () => {
  const cleaned = sanitizeValue({
    title: '<script>evil()</script>Hello',
    nested: ['<i>World</i>'],
  });
  assert.deepEqual(cleaned, { title: 'Hello', nested: ['World'] });
});

test('errorHandler returns structured JSON for AppError and PostgreSQL 23505', () => {
  let captured = null;
  const res = {
    status(code) {
      captured = { code };
      return this;
    },
    json(body) {
      captured.body = body;
    },
  };

  errorHandler(new AppError(403, 'Forbidden', 'FORBIDDEN'), {}, res, () => {});
  assert.equal(captured.code, 403);
  assert.equal(captured.body.error.code, 'FORBIDDEN');

  errorHandler({ code: '23505', message: 'duplicate key' }, {}, res, () => {});
  assert.equal(captured.code, 409);
});
