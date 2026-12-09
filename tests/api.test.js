import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { createRequire } from 'node:module';
import { createInMemoryPool } from './mock-pool.js';

const require = createRequire(import.meta.url);
const { createNestApp } = require('../dist/src/app.factory');

function invokeApp(handler, { method = 'GET', url = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = { ...headers };

    let rawBody = '';
    if (body !== null && body !== undefined) {
      rawBody = typeof body === 'string' ? body : JSON.stringify(body);
      req.headers['content-type'] = req.headers['content-type'] || 'application/json';
      req.headers['content-length'] = Buffer.byteLength(rawBody).toString();
    }

    const res = new http.ServerResponse(req);
    const chunks = [];
    res.assignSocket(socket);
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = text;
      }
      resolve({ status: res.statusCode, headers: res.getHeaders(), body: json });
    };

    handler(req, res, (err) => {
      if (err) reject(err);
    });

    if (rawBody) req.push(rawBody);
    req.push(null);
  });
}

async function setupFixture(rateLimitMax = 200) {
  const pool = createInMemoryPool();
  const hash = await bcrypt.hash('Password123!', 10);

  const admin = { id: crypto.randomUUID(), name: 'Admin', email: 'admin@test.ai', password_hash: hash, role: 'ADMIN' };
  const auditor = { id: crypto.randomUUID(), name: 'Auditor', email: 'auditor@test.ai', password_hash: hash, role: 'AUDITOR' };
  const viewer = { id: crypto.randomUUID(), name: 'Viewer', email: 'viewer@test.ai', password_hash: hash, role: 'VIEWER' };
  pool.state.users.push(admin, auditor, viewer);

  const rule = {
    id: crypto.randomUUID(),
    name: 'Greeting Check',
    description: 'Introduce self',
    required_phrase: 'name is',
    category: 'Greeting',
    points: 10,
    is_critical_fail: false,
    is_active: true,
  };
  pool.state.checklist_rules.push(rule);

  const callId = crypto.randomUUID();
  pool.state.calls.push(
    { id: callId, external_id: 'CALL-1', agent_name: 'Alex', audio_url: 'uploads/sample.mp3', status: 'AUDITED', score: 100, risk_level: 'LOW', is_automatic_fail: false, created_at: new Date().toISOString() },
    { id: crypto.randomUUID(), external_id: 'CALL-2', agent_name: 'Sarah', audio_url: 'uploads/sample.mp3', status: 'NEEDS_REVIEW', score: 50, risk_level: 'HIGH', is_automatic_fail: true, created_at: new Date().toISOString() },
    { id: crypto.randomUUID(), external_id: 'CALL-3', agent_name: 'James', audio_url: 'uploads/sample.mp3', status: 'COMPLETED', score: 80, risk_level: 'MEDIUM', is_automatic_fail: false, created_at: new Date().toISOString() },
  );
  pool.state.call_rule_results.push({
    id: crypto.randomUUID(),
    call_id: callId,
    rule_id: rule.id,
    ai_status: 'PASSED',
    ai_reason: 'Matched',
    override_status: null,
  });

  const events = [];
  const nestApp = await createNestApp({ pool, broadcast: (ev) => events.push(ev), rateLimitMax });
  const handler = nestApp.getHttpAdapter().getInstance();

  const loginAs = async (email) => {
    const res = await invokeApp(handler, {
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { email, password: 'Password123!' },
    });
    return res.body;
  };

  return { nestApp, handler, pool, events, callId, ruleId: rule.id, loginAs };
}

test('GET /api/health returns 200 and connected db status', async () => {
  const { nestApp, handler } = await setupFixture();
  const res = await invokeApp(handler, { url: '/api/health' });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.db, 'connected');
  await nestApp.close();
});

test('POST /api/v1/auth/register creates VIEWER account and returns tokens', async () => {
  const { nestApp, handler } = await setupFixture();
  const res = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/auth/register',
    body: { name: 'New User', email: 'new@test.ai', password: 'Password123!' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'VIEWER');
  assert.ok(res.body.accessToken);
  assert.ok(res.body.refreshToken);
  await nestApp.close();
});

test('POST /api/v1/auth/register rejects duplicate email and short password', async () => {
  const { nestApp, handler } = await setupFixture();
  const dup = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/auth/register',
    body: { name: 'Dup', email: 'admin@test.ai', password: 'Password123!' },
  });
  assert.equal(dup.status, 409);

  const shortPass = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/auth/register',
    body: { name: 'Short', email: 'short@test.ai', password: '123' },
  });
  assert.equal(shortPass.status, 400);
  await nestApp.close();
});

test('POST /api/v1/auth/login rejects invalid credentials with 401', async () => {
  const { nestApp, handler } = await setupFixture();
  const res = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { email: 'admin@test.ai', password: 'WrongPassword!' },
  });
  assert.equal(res.status, 401);
  await nestApp.close();
});

test('POST /api/v1/auth/refresh rotates refresh token and blocks reuse', async () => {
  const { nestApp, handler, loginAs } = await setupFixture();
  const session = await loginAs('viewer@test.ai');

  const rotated = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/auth/refresh',
    body: { refreshToken: session.refreshToken },
  });
  assert.equal(rotated.status, 200);
  assert.notEqual(rotated.body.refreshToken, session.refreshToken);

  const reuse = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/auth/refresh',
    body: { refreshToken: session.refreshToken },
  });
  assert.equal(reuse.status, 401);
  await nestApp.close();
});

test('RBAC: unauthenticated requests to protected endpoints return 401', async () => {
  const { nestApp, handler } = await setupFixture();
  const res = await invokeApp(handler, { url: '/api/v1/calls' });
  assert.equal(res.status, 401);
  await nestApp.close();
});

test('RBAC: VIEWER cannot create rules or delete calls (403)', async () => {
  const { nestApp, handler, callId, loginAs } = await setupFixture();
  const { accessToken } = await loginAs('viewer@test.ai');
  const headers = { authorization: `Bearer ${accessToken}` };

  const ruleRes = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/rules',
    headers,
    body: { name: 'Test', requiredPhrase: 'hi' },
  });
  assert.equal(ruleRes.status, 403);

  const delRes = await invokeApp(handler, {
    method: 'DELETE',
    url: `/api/v1/calls/${callId}`,
    headers,
  });
  assert.equal(delRes.status, 403);
  await nestApp.close();
});

test('RBAC: AUDITOR can override rules and add notes, but cannot manage users (403)', async () => {
  const { nestApp, handler, callId, ruleId, events, loginAs } = await setupFixture();
  const { accessToken } = await loginAs('auditor@test.ai');
  const headers = { authorization: `Bearer ${accessToken}` };

  const ovr = await invokeApp(handler, {
    method: 'POST',
    url: `/api/v1/calls/${callId}/override`,
    headers,
    body: { ruleId, status: 'FAILED', justification: 'Missed intro' },
  });
  assert.equal(ovr.status, 200);
  assert.equal(ovr.body.score, 0);
  assert.equal(events.length, 1);

  const note = await invokeApp(handler, {
    method: 'POST',
    url: `/api/v1/calls/${callId}/notes`,
    headers,
    body: { timestampMs: 1200, text: 'Verified audio' },
  });
  assert.equal(note.status, 201);

  const usersRes = await invokeApp(handler, { url: '/api/v1/users', headers });
  assert.equal(usersRes.status, 403);
  await nestApp.close();
});

test('RBAC: ADMIN can create/update/delete compliance rules and delete calls', async () => {
  const { nestApp, handler, callId, loginAs } = await setupFixture();
  const { accessToken } = await loginAs('admin@test.ai');
  const headers = { authorization: `Bearer ${accessToken}` };

  const created = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/rules',
    headers,
    body: { name: 'Empathy', requiredPhrase: 'sorry', category: 'Tone', points: 10 },
  });
  assert.equal(created.status, 201);

  const updated = await invokeApp(handler, {
    method: 'PUT',
    url: `/api/v1/rules/${created.body.id}`,
    headers,
    body: { points: 20 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.points, 20);

  const delCall = await invokeApp(handler, {
    method: 'DELETE',
    url: `/api/v1/calls/${callId}`,
    headers,
  });
  assert.equal(delCall.status, 200);
  await nestApp.close();
});

test('GET /api/v1/calls supports server-side pagination and multi-criteria filtering', async () => {
  const { nestApp, handler, loginAs } = await setupFixture();
  const { accessToken } = await loginAs('viewer@test.ai');
  const headers = { authorization: `Bearer ${accessToken}` };

  const page1 = await invokeApp(handler, { url: '/api/v1/calls?page=1&limit=2', headers });
  assert.equal(page1.status, 200);
  assert.equal(page1.body.items.length, 2);
  assert.equal(page1.body.total, 3);
  assert.equal(page1.body.totalPages, 2);

  const highOnly = await invokeApp(handler, { url: '/api/v1/calls?riskLevel=HIGH&search=Sarah', headers });
  assert.equal(highOnly.status, 200);
  assert.equal(highOnly.body.items.length, 1);
  assert.equal(highOnly.body.items[0].agent_name, 'Sarah');
  await nestApp.close();
});

test('Security: XSS tags are sanitized and security headers are set', async () => {
  const { nestApp, handler, loginAs } = await setupFixture();
  const { accessToken } = await loginAs('admin@test.ai');
  const res = await invokeApp(handler, {
    method: 'POST',
    url: '/api/v1/rules',
    headers: { authorization: `Bearer ${accessToken}` },
    body: { name: '<script>alert(1)</script>Clean Rule', requiredPhrase: '<b>hello</b>' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.name, 'Clean Rule');
  assert.equal(res.body.required_phrase, 'hello');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-frame-options'], 'DENY');
  await nestApp.close();
});

test('Security: Rate limiter returns 429 when request limit is exceeded', async () => {
  const { nestApp, handler } = await setupFixture(2);
  await invokeApp(handler, { url: '/api/health' });
  await invokeApp(handler, { url: '/api/health' });
  const third = await invokeApp(handler, { url: '/api/health' });
  assert.equal(third.status, 429);
  assert.equal(third.body.error.code, 'RATE_LIMITED');
  await nestApp.close();
});
