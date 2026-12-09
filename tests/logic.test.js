import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ForbiddenException } from '@nestjs/common';

const require = createRequire(import.meta.url);
const { auditTranscript, calculateScore, SAMPLE_TRANSCRIPT } = require('../dist/src/common/audit.helpers');
const { sanitizeValue } = require('../dist/src/common/security');
const { AllExceptionsFilter } = require('../dist/src/common/http-exception.filter');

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

test('AllExceptionsFilter returns structured JSON for HttpException and PostgreSQL 23505', () => {
  const filter = new AllExceptionsFilter();
  let captured = null;
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({
        status(code) {
          captured = { code };
          return this;
        },
        json(body) {
          captured.body = body;
        },
      }),
    }),
  };

  filter.catch(new ForbiddenException('Forbidden'), host);
  assert.equal(captured.code, 403);
  assert.equal(captured.body.error.code, 'FORBIDDEN');

  filter.catch({ code: '23505', message: 'duplicate key' }, host);
  assert.equal(captured.code, 409);
});
