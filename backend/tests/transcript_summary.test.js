import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import app from '../src/app.js';
import { closeDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';

function createMockDb() {
  const store = new Map();
  const bucket = (name) => {
    if (!store.has(name)) store.set(name, []);
    return store.get(name);
  };
  const match = (doc, q = {}) =>
    Object.entries(q).every(([k, v]) => {
      if (doc[k] instanceof ObjectId || v instanceof ObjectId) return String(doc[k]) === String(v);
      return doc[k] === v;
    });
  const makeCursor = (rows) => ({
    sort() { return this; },
    skip(n) { rows = rows.slice(n); return this; },
    limit(n) { rows = rows.slice(0, n); return this; },
    async toArray() { return rows.map((r) => ({ ...r })); },
  });

  return {
    store,
    db: {
      command: async () => ({ ok: 1 }),
      collection(name) {
        const docs = bucket(name);
        return {
          createIndex: async () => `${name}_idx`,
          async findOne(q = {}, opts = {}) {
            const f = docs.find((d) => match(d, q));
            if (!f) return null;
            const copy = { ...f };
            if (opts.projection) {
              for (const [k, v] of Object.entries(opts.projection)) {
                if (v === 0) delete copy[k];
              }
            }
            return copy;
          },
          find(q = {}) {
            return makeCursor(docs.filter((d) => match(d, q)));
          },
          async countDocuments(q = {}) {
            return docs.filter((d) => match(d, q)).length;
          },
          async insertOne(doc) {
            const _id = doc._id || new ObjectId();
            docs.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async updateOne(q, u, opts = {}) {
            let f = docs.find((d) => match(d, q));
            if (!f && opts.upsert) {
              f = { _id: new ObjectId(), ...(u.$setOnInsert || {}), ...(u.$set || {}) };
              docs.push(f);
              return { upsertedId: f._id, matchedCount: 0, modifiedCount: 0 };
            }
            if (!f) return { matchedCount: 0, modifiedCount: 0 };
            if (u.$set) Object.assign(f, u.$set);
            return { matchedCount: 1, modifiedCount: 1 };
          },
        };
      },
    },
  };
}

let server;
let baseUrl;
let origUri, origConnect, origDb, origClose, origGemini;
let cookie;
let roomCode;

before(async () => {
  origUri = env.mongoUri;
  origConnect = MongoClient.prototype.connect;
  origDb = MongoClient.prototype.db;
  origClose = MongoClient.prototype.close;
  origGemini = env.geminiApiKey;

  const mock = createMockDb();
  env.mongoUri = 'mongodb+srv://mock:mock@example.mongodb.net/meetdoc_test';
  env.geminiApiKey = ''; // Ensure tests never make live Gemini API calls
  MongoClient.prototype.connect = async function () { return this; };
  MongoClient.prototype.db = function () { return mock.db; };
  MongoClient.prototype.close = async function () {};

  await closeDB().catch(() => {});
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  // Sign up a host user and create a meeting
  const signup = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Host User',
      email: 'host-tx@example.com',
      password: 'StrongPassword123!',
    }),
  });
  cookie = (signup.headers.get('set-cookie') || '').split(';')[0];

  const meetingRes = await fetch(`${baseUrl}/api/meetings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify({ title: 'Transcript Sync Test', mode: 'instant' }),
  });
  const meetingBody = await meetingRes.json();
  roomCode = meetingBody.meeting.roomCode;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await closeDB().catch(() => {});
  MongoClient.prototype.connect = origConnect;
  MongoClient.prototype.db = origDb;
  MongoClient.prototype.close = origClose;
  env.mongoUri = origUri;
  env.geminiApiKey = origGemini;
});

test('Transcript & Summary: empty meeting returns clear 400 when generating summary', async () => {
  const res = await fetch(`${baseUrl}/api/ai/meetings/${roomCode}/summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify({ force: false }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.message, /No transcript lines are available/i);
});

test('Transcript & Summary: saves line, deduplicates clientSegmentId, and passes transcript check for summary', async () => {
  const payload = {
    text: 'Today we finalized the backend API and dashboard UI.',
    language: 'en',
    startTime: 2.5,
    endTime: 6.1,
    isFinal: true,
    clientSegmentId: 'seg-unique-001',
    source: 'browser-webgpu',
  };

  const first = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify(payload),
  });
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.transcript.speakerName, 'Host User');
  assert.equal(firstBody.transcript.text, payload.text);
  assert.equal(firstBody.transcript.isFinal, true);

  // Retry with identical clientSegmentId -> deduplicated (200 duplicate: true)
  const dup = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify(payload),
  });
  assert.equal(dup.status, 200);
  const dupBody = await dup.json();
  assert.equal(dupBody.duplicate, true);

  // GET returns exactly 1 persisted transcript line
  const list = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts`, {
    headers: { Cookie: cookie },
  });
  assert.equal(list.status, 200);
  const listBody = await list.json();
  assert.equal(listBody.transcripts.length, 1);

  // Summary endpoint finds the transcript line and proceeds to Gemini check (503 since key is blank in test)
  const sumRes = await fetch(`${baseUrl}/api/ai/meetings/${roomCode}/summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify({ force: false }),
  });
  assert.equal(sumRes.status, 503);
  const sumBody = await sumRes.json();
  assert.match(sumBody.message, /GEMINI_API_KEY/i);
});
