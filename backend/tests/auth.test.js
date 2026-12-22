import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import app from '../src/app.js';
import { closeDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { getAuthCookieOptions } from '../src/utils/jwt.js';

function createInMemoryMongo() {
  const store = new Map();

  function getBucket(name) {
    if (!store.has(name)) store.set(name, []);
    return store.get(name);
  }

  function matches(doc, query = {}) {
    return Object.entries(query).every(([key, val]) => {
      if (val && typeof val === 'object' && !(val instanceof ObjectId) && !(val instanceof Date)) {
        if ('$gt' in val) return doc[key] > val.$gt;
        if ('$in' in val) return val.$in.some((item) => String(item) === String(doc[key]));
      }
      if (doc[key] instanceof ObjectId || val instanceof ObjectId) {
        return String(doc[key]) === String(val);
      }
      return doc[key] === val;
    });
  }

  function applyProjection(doc, projection) {
    if (!projection || !doc) return doc ? { ...doc } : null;
    const copy = { ...doc };
    for (const [k, v] of Object.entries(projection)) {
      if (v === 0) delete copy[k];
    }
    return copy;
  }

  return {
    store,
    db: {
      command: async () => ({ ok: 1 }),
      collection(name) {
        const docs = getBucket(name);
        return {
          createIndex: async () => `${name}_idx`,
          async findOne(query = {}, opts = {}) {
            const found = docs.find((d) => matches(d, query));
            return applyProjection(found, opts.projection);
          },
          async insertOne(doc) {
            const _id = doc._id || new ObjectId();
            docs.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async updateOne(query, update) {
            const found = docs.find((d) => matches(d, query));
            if (!found) return { matchedCount: 0, modifiedCount: 0 };
            if (update.$set) Object.assign(found, update.$set);
            if (update.$inc) {
              for (const [k, v] of Object.entries(update.$inc)) {
                found[k] = Number(found[k] || 0) + v;
              }
            }
            return { matchedCount: 1, modifiedCount: 1 };
          },
          async updateMany(query, update) {
            let count = 0;
            for (const found of docs) {
              if (matches(found, query)) {
                if (update.$set) Object.assign(found, update.$set);
                count += 1;
              }
            }
            return { modifiedCount: count };
          },
          async deleteOne(query) {
            const idx = docs.findIndex((d) => matches(d, query));
            if (idx >= 0) {
              docs.splice(idx, 1);
              return { deletedCount: 1 };
            }
            return { deletedCount: 0 };
          },
        };
      },
    },
  };
}

let server;
let baseUrl;
let origUri;
let origConnect;
let origDb;
let origClose;
let mockMongo;

before(async () => {
  origUri = env.mongoUri;
  origConnect = MongoClient.prototype.connect;
  origDb = MongoClient.prototype.db;
  origClose = MongoClient.prototype.close;

  mockMongo = createInMemoryMongo();
  env.mongoUri = 'mongodb+srv://mock:mock@example.mongodb.net/meetdoc_test';
  MongoClient.prototype.connect = async function () {
    return this;
  };
  MongoClient.prototype.db = function () {
    return mockMongo.db;
  };
  MongoClient.prototype.close = async function () {};

  await closeDB().catch(() => {});
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await closeDB().catch(() => {});
  MongoClient.prototype.connect = origConnect;
  MongoClient.prototype.db = origDb;
  MongoClient.prototype.close = origClose;
  env.mongoUri = origUri;
});

test('Auth regression: signup persists user, sets HttpOnly cookie, and blocks duplicate signup', async () => {
  const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Deepak Arya',
      email: 'deepak@example.com',
      password: 'StrongPassword123!',
    }),
  });
  assert.equal(signupRes.status, 201);
  const cookie = (signupRes.headers.get('set-cookie') || '').split(';')[0];
  assert.match(cookie, /^meetdoc_token=/);
  const signupBody = await signupRes.json();
  assert.equal(signupBody.success, true);
  assert.equal(signupBody.token, undefined);
  assert.equal(signupBody.user.passwordHash, undefined);
  assert.equal(signupBody.user.email, 'deepak@example.com');

  // Duplicate signup blocked (409)
  const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Deepak Copy',
      email: 'deepak@example.com',
      password: 'AnotherPassword123!',
    }),
  });
  assert.equal(dupRes.status, 409);

  // /api/auth/me returns persisted user
  const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.user.name, 'Deepak Arya');
});

test('Auth regression: invalid login fails generically, valid login works, logout revokes tokenVersion', async () => {
  const badRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'deepak@example.com', password: 'WrongPassword!' }),
  });
  assert.equal(badRes.status, 401);
  const badBody = await badRes.json();
  assert.equal(badBody.message, 'Invalid email or password.');

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'deepak@example.com', password: 'StrongPassword123!' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: 'http://localhost:5173' },
  });
  assert.equal(logoutRes.status, 200);

  // Old cookie must be rejected after tokenVersion increment on logout
  const afterLogoutMe = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(afterLogoutMe.status, 401);
});

test('Auth regression: Google auth validates input and returns safe failure when unconfigured or invalid', async () => {
  const shortRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'bad' }),
  });
  assert.equal(shortRes.status, 400);

  const validFormatRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'fake-google-id-token-value' }),
  });
  // 503 if GOOGLE_CLIENT_ID is unset locally, 401 if set and token fails verification
  assert.ok([401, 503].includes(validFormatRes.status), `Unexpected status ${validFormatRes.status}`);
});

test('Auth regression: database unavailable returns safe 503 without leaking secrets', async () => {
  await closeDB();
  const prevConnect = MongoClient.prototype.connect;
  MongoClient.prototype.connect = async function () {
    throw new Error('secret-mongo-uri-leak-check');
  };

  try {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'Password123!' }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.message, 'Database service is temporarily unavailable.');
    assert.equal(body.message.includes('secret-mongo-uri'), false);
  } finally {
    MongoClient.prototype.connect = prevConnect;
    await closeDB().catch(() => {});
  }
});

test('Cookie persistence: Vercel/production uses HttpOnly, Secure, SameSite=None, Partitioned', () => {
  const prevProd = env.isProd;
  const prevVercel = env.isVercel;
  try {
    env.isProd = false;
    env.isVercel = true;
    const opts = getAuthCookieOptions();
    assert.equal(opts.httpOnly, true);
    assert.equal(opts.secure, true);
    assert.equal(opts.sameSite, 'none');
    assert.equal(opts.partitioned, true);
    assert.equal(opts.path, '/');

    env.isProd = false;
    env.isVercel = false;
    const localOpts = getAuthCookieOptions();
    assert.equal(localOpts.httpOnly, true);
    assert.equal(localOpts.secure, false);
    assert.equal(localOpts.sameSite, 'lax');
  } finally {
    env.isProd = prevProd;
    env.isVercel = prevVercel;
  }
});

test('Session persistence: login -> cookie -> /api/auth/me -> reload /api/auth/me succeeds', async () => {
  await closeDB().catch(() => {});
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'deepak@example.com', password: 'StrongPassword123!' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
  assert.match(cookie, /^meetdoc_token=/);

  const meFirst = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(meFirst.status, 200);
  const meReload = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(meReload.status, 200);
  const body = await meReload.json();
  assert.equal(body.user.email, 'deepak@example.com');
});
