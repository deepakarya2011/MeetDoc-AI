import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('Guest login: creates HttpOnly cookie session with server-generated guest ID and ignores spoofed role/id', async () => {
  const res = await fetch(`${baseUrl}/api/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Rohan Verma',
      id: '507f1f77bcf86cd799439011',
      role: 'admin',
    }),
  });
  assert.equal(res.status, 200);

  const setCookie = res.headers.get('set-cookie') || '';
  assert.match(setCookie, /meetdoc_token=/);
  assert.match(setCookie, /HttpOnly/i);

  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.token, undefined, 'JWT must not be exposed in JSON body');
  assert.equal(body.user.role, 'guest');
  assert.equal(body.user.isGuest, true);
  assert.equal(body.user.name, 'Rohan Verma');
  assert.match(body.user.id, /^guest_[a-f0-9]{32}$/);

  const cookieHeader = setCookie.split(';')[0];

  // /api/auth/me works for guest
  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookieHeader },
  });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.user.isGuest, true);

  // Registered-user-only endpoints strictly return 403 for guest
  const forbiddenEndpoints = [
    ['GET', '/api/dashboard/overview'],
    ['GET', '/api/meetings'],
    ['POST', '/api/meetings', { title: 'Hack' }],
    ['GET', '/api/history/meetings'],
    ['GET', '/api/ai/status'],
    ['POST', '/api/ai/chat', { question: 'secret?' }],
    ['PATCH', '/api/users/profile', { name: 'Nope' }],
    ['DELETE', '/api/users/me'],
    ['GET', '/api/meetings/abc-defg-hij/transcripts/export'],
    ['POST', '/api/meetings/abc-defg-hij/end'],
  ];

  for (const [method, path, payload] of forbiddenEndpoints) {
    const r = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Cookie: cookieHeader,
        Origin: 'http://localhost:5173',
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    assert.equal(r.status, 403, `Expected 403 for guest on ${method} ${path}, got ${r.status}`);
    const errBody = await r.json();
    assert.match(errBody.message, /registered account/i, `Expected role guard 403 on ${method} ${path}`);
  }

  // Logout clears cookie (with valid Origin)
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookieHeader, Origin: 'http://localhost:5173' },
  });
  assert.equal(logoutRes.status, 200);
  const clearedCookie = logoutRes.headers.get('set-cookie') || '';
  assert.match(clearedCookie, /meetdoc_token=;/);
});

test('Guest login: validates display name length', async () => {
  for (const badName of ['', 'A', 'X'.repeat(50)]) {
    const res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: badName }),
    });
    assert.equal(res.status, 400, `Expected 400 for name length ${badName.length}`);
  }
});

test('Guest login: expired guest JWT is rejected (401)', async () => {
  const expiredGuestJwt = jwt.sign(
    { sub: 'guest_0123456789abcdef0123456789abcdef', name: 'Old Guest', role: 'guest' },
    env.jwtSecret,
    { expiresIn: -10, algorithm: 'HS256', issuer: 'meetdoc-api' }
  );
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: `meetdoc_token=${expiredGuestJwt}` },
  });
  assert.equal(res.status, 401);
});

test('Guest login: emits rate-limit headers', async () => {
  const res = await fetch(`${baseUrl}/api/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Rate Limit Check' }),
  });
  assert.ok(res.headers.get('ratelimit-limit') || res.headers.get('x-ratelimit-limit'));
});

test('Meeting upsert: no conflicting field paths between $setOnInsert and $set', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../src/controllers/meetingController.js'),
    'utf8'
  );
  const setOnInsertMatch = src.match(/\$setOnInsert:\s*\{([^}]*)\}/);
  const setMatch = src.match(/\$setOnInsert:\s*\{[^}]*\},\s*\$set:\s*\{([^}]*)\}/);
  assert.ok(setOnInsertMatch, 'Expected $setOnInsert block in meetingController.js');
  assert.ok(setMatch, 'Expected $set block alongside $setOnInsert in meetingController.js');

  const extractKeys = (block) =>
    [...block.matchAll(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*[,:]/gm)].map((m) => m[1]);

  const insertKeys = new Set(extractKeys(setOnInsertMatch[1]));
  const setKeys = extractKeys(setMatch[1]);
  const conflicts = setKeys.filter((k) => insertKeys.has(k));

  assert.deepEqual(
    conflicts,
    [],
    `Found conflicting MongoDB update paths in both $setOnInsert and $set: ${conflicts.join(', ')}`
  );
  assert.ok(insertKeys.has('isGuest'), 'Expected isGuest to remain set in $setOnInsert');
});
