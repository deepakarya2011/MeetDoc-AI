import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import jwt from 'jsonwebtoken';
import { ObjectId } from 'mongodb';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { sanitizeUser } from '../src/middleware/auth.js';
import { sanitizeMongoInput } from '../src/middleware/security.js';
import { signToken, verifyToken } from '../src/utils/jwt.js';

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

test('Security headers: CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy present', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(res.headers.get('content-security-policy'), 'Expected CSP header');
  assert.ok(res.headers.get('permissions-policy'), 'Expected Permissions-Policy header');
});

test('JWT security: rejects invalid token and expired token', async () => {
  const invalidRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Bearer not-a-valid-jwt' },
  });
  assert.equal(invalidRes.status, 401);

  const expiredToken = jwt.sign(
    { sub: new ObjectId().toString(), role: 'member', tv: 0 },
    env.jwtSecret,
    { expiresIn: -10, algorithm: 'HS256', issuer: 'meetdoc-api' }
  );
  const expiredRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expiredRes.status, 401);
});

test('JWT security: rejects tokens with wrong issuer', () => {
  const forgedIssuer = jwt.sign(
    { sub: new ObjectId().toString(), role: 'member', tv: 0 },
    env.jwtSecret,
    { expiresIn: '1h', algorithm: 'HS256', issuer: 'attacker-issuer' }
  );
  assert.throws(() => verifyToken(forgedIssuer));
  const valid = signToken({ sub: new ObjectId().toString(), role: 'member', tv: 0 });
  assert.equal(verifyToken(valid).iss, 'meetdoc-api');
});

test('CSRF protection: blocks cookie-authenticated POST from untrusted origin', async () => {
  const res = await fetch(`${baseUrl}/api/meetings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: 'meetdoc_token=fake-cookie-token',
      Origin: 'https://evil-attacker.example',
    },
    body: JSON.stringify({ title: 'CSRF Test' }),
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.match(body.message, /CSRF/i);
});

test('MongoDB operator injection: sanitizeMongoInput strips $, dotted, and prototype keys', () => {
  const req = {
    body: {
      email: 'user@example.com',
      $gt: '',
      password: { $ne: null },
      'nested.field': 'x',
      safeArr: [{ ok: 1, $where: '1==1' }],
    },
    query: { status: 'active', $regex: '.*' },
    params: { id: 'abc-defg-hij' },
  };
  let nextCalled = false;
  sanitizeMongoInput(req, {}, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal('$gt' in req.body, false);
  assert.equal('$ne' in req.body.password, false);
  assert.equal('nested.field' in req.body, false);
  assert.equal('$where' in req.body.safeArr[0], false);
  assert.equal('$regex' in req.query, false);
  assert.equal(req.body.email, 'user@example.com');
  assert.equal(req.query.status, 'active');
});

test('Data exposure: sanitizeUser strips passwordHash, googleId, avatarPublicId, tokenVersion', () => {
  const fakeUser = {
    _id: new ObjectId(),
    name: 'Test User',
    email: 'test@example.com',
    passwordHash: 'secret-bcrypt-hash',
    googleId: '1234567890',
    avatarPublicId: 'meetdoc/avatars/user_1',
    tokenVersion: 3,
    role: 'member',
  };
  const safe = sanitizeUser(fakeUser);
  assert.equal(safe.passwordHash, undefined);
  assert.equal(safe.googleId, undefined);
  assert.equal(safe.avatarPublicId, undefined);
  assert.equal(safe.tokenVersion, undefined);
  assert.equal(safe._id, undefined);
  assert.equal(typeof safe.id, 'string');
  assert.equal(safe.email, 'test@example.com');
});

test('Account deletion endpoint requires authentication (401)', async () => {
  const res = await fetch(`${baseUrl}/api/users/me`, { method: 'DELETE' });
  assert.equal(res.status, 401);
});

test('Rate limiting headers are emitted on auth endpoints', async () => {
  const res = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' });
  assert.ok(res.headers.get('ratelimit-limit') || res.headers.get('x-ratelimit-limit'));
});
