import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import app from '../src/app.js';
import { closeDB } from '../src/config/db.js';
import { ensureIndexes } from '../src/config/indexes.js';
import { env } from '../src/config/env.js';

function createMockDb() {
  const store = new Map();
  const bucket = (name) => {
    if (!store.has(name)) store.set(name, []);
    return store.get(name);
  };
  const match = (doc, q = {}) =>
    Object.entries(q).every(([k, v]) => {
      if (v && typeof v === 'object' && !(v instanceof ObjectId) && Array.isArray(v.$in)) {
        return v.$in.includes(doc[k]);
      }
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

test('Language modes: saves english, hindi, hinglish, auto (case-insensitive) and rejects invalid', async () => {
  const cases = [
    { input: 'English', expected: 'english', text: 'Let us finalize the release schedule today.', id: 'lang-en-1' },
    { input: 'HINDI', expected: 'hindi', text: 'आज हमें वेबसाइट का बैकएंड पूरा करना है।', id: 'lang-hi-1' },
    { input: 'Hinglish', expected: 'hinglish', text: 'Bhai mujhe ek website banani hai using React.', id: 'lang-hg-1' },
    { input: 'auto', expected: 'auto', text: 'Testing automatic language detection mode.', id: 'lang-au-1' },
  ];

  for (const c of cases) {
    const res = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        text: c.text,
        language: c.input,
        startTime: 10,
        endTime: 14,
        isFinal: true,
        clientSegmentId: c.id,
        source: 'browser-wasm',
      }),
    });
    assert.equal(res.status, 201, `Expected 201 for language=${c.input}`);
    const body = await res.json();
    assert.equal(body.transcript.language, c.expected);
    assert.equal(body.transcript.text, c.text);
  }

  // Unsupported language must be rejected with clear 400 validation error
  const bad = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify({
      text: 'Invalid language test',
      language: 'klingon',
      clientSegmentId: 'lang-bad-1',
    }),
  });
  assert.equal(bad.status, 400);
  const badBody = await bad.json();
  assert.match(JSON.stringify(badBody), /Unsupported language/i);

  // Filter retrieval across every supported mode (including legacy 'en' alias)
  for (const lang of ['english', 'hindi', 'hinglish', 'auto']) {
    const filtered = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts?language=${lang}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(filtered.status, 200);
    const data = await filtered.json();
    assert.ok(data.transcripts.length >= 1, `Expected results for filter language=${lang}`);
  }

  const legacyEn = await fetch(`${baseUrl}/api/meetings/${roomCode}/transcripts?language=en`, {
    headers: { Cookie: cookie },
  });
  const legacyEnData = await legacyEn.json();
  assert.equal(legacyEnData.transcripts.length, 2); // 'seg-unique-001' ('english' from 'en') + 'lang-en-1'

  // Summary endpoint accepts mixed-language meeting transcripts and reaches Gemini check
  const sumRes = await fetch(`${baseUrl}/api/ai/meetings/${roomCode}/summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'http://localhost:5173' },
    body: JSON.stringify({ force: true }),
  });
  assert.equal(sumRes.status, 503);
  const sumBody = await sumRes.json();
  assert.match(sumBody.message, /GEMINI_API_KEY/i);
});

test('MongoDB indexes: migrates legacy text_text index to disable language_override on transcripts.language', async () => {
  const dropped = [];
  const created = [];
  const fakeDb = {
    collection(name) {
      return {
        listIndexes() {
          return {
            async toArray() {
              if (name === 'transcripts') {
                return [{ name: 'text_text', key: { _fts: 'text' }, default_language: 'english', language_override: 'language' }];
              }
              return [];
            },
          };
        },
        async dropIndex(indexName) {
          dropped.push({ collection: name, indexName });
        },
        async createIndex(keys, opts) {
          created.push({ collection: name, keys, opts });
          return `${name}_idx`;
        },
      };
    },
  };

  await ensureIndexes(fakeDb);

  assert.deepEqual(dropped, [{ collection: 'transcripts', indexName: 'text_text' }]);
  const textCreate = created.find(
    (c) => c.collection === 'transcripts' && c.keys && c.keys.text === 'text'
  );
  assert.ok(textCreate, 'Expected transcripts text index to be recreated');
  assert.equal(textCreate.opts.default_language, 'none');
  assert.equal(textCreate.opts.language_override, 'textIndexLanguage');
});
