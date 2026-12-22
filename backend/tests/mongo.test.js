import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import { MongoClient } from 'mongodb';
import { closeDB, connectDB, getCollection, isDBConnected } from '../src/config/db.js';
import { env } from '../src/config/env.js';

let origUri;
let origConnect;
let origDb;
let origClose;

function makeMockDb(tracker = {}) {
  return {
    command: async (cmd) => {
      if (tracker.pingFail) throw tracker.pingFail;
      tracker.pings = (tracker.pings || 0) + 1;
      return { ok: 1, cmd };
    },
    collection: (name) => ({
      name,
      createIndex: async () => {
        tracker.indexes = (tracker.indexes || 0) + 1;
        return `${name}_idx`;
      },
    }),
  };
}

beforeEach(async () => {
  origUri = env.mongoUri;
  origConnect = MongoClient.prototype.connect;
  origDb = MongoClient.prototype.db;
  origClose = MongoClient.prototype.close;
  env.mongoUri = 'mongodb+srv://test-user:test-secret@example-cluster.mongodb.net/?retryWrites=true';
  await closeDB().catch(() => {});
});

afterEach(async () => {
  MongoClient.prototype.connect = origConnect;
  MongoClient.prototype.db = origDb;
  MongoClient.prototype.close = origClose;
  await closeDB().catch(() => {});
  env.mongoUri = origUri;
});

test('MongoDB: successful connect pings DB, creates indexes, and exposes collection', async () => {
  const tracker = {};
  MongoClient.prototype.connect = async function () {
    tracker.connects = (tracker.connects || 0) + 1;
    return this;
  };
  MongoClient.prototype.db = function () {
    return makeMockDb(tracker);
  };
  MongoClient.prototype.close = async function () {
    tracker.closes = (tracker.closes || 0) + 1;
  };

  const db = await connectDB();
  assert.ok(db);
  assert.equal(isDBConnected(), true);
  assert.equal(tracker.connects, 1);
  assert.equal(tracker.pings, 1);
  assert.ok(tracker.indexes > 0, 'Expected ensureIndexes to create indexes');

  const users = await getCollection('users');
  assert.equal(users.name, 'users');
});

test('MongoDB: failed connection returns safe 503 without leaking URI and closes client', async () => {
  let closed = false;
  MongoClient.prototype.connect = async function () {
    const err = new Error('auth failed for mongodb+srv://test-user:test-secret@example-cluster');
    err.code = 18;
    throw err;
  };
  MongoClient.prototype.close = async function () {
    closed = true;
  };

  await assert.rejects(
    () => connectDB(),
    (err) => {
      assert.equal(err.statusCode, 503);
      assert.equal(err.message, 'Database service is temporarily unavailable.');
      assert.equal(err.message.includes('test-secret'), false);
      return true;
    }
  );

  assert.equal(closed, true, 'Expected failed MongoClient to be closed');
  assert.equal(isDBConnected(), false);
});

test('MongoDB: connection timeout error is handled safely with 503', async () => {
  let closed = false;
  MongoClient.prototype.connect = async function () {
    const err = new Error('Server selection timed out after 8000 ms');
    err.name = 'MongoServerSelectionError';
    throw err;
  };
  MongoClient.prototype.close = async function () {
    closed = true;
  };

  await assert.rejects(
    () => connectDB(),
    (err) => err.statusCode === 503 && err.message === 'Database service is temporarily unavailable.'
  );
  assert.equal(closed, true);
  assert.equal(isDBConnected(), false);
});

test('MongoDB: concurrent connectDB() calls share one in-flight connection promise', async () => {
  const tracker = {};
  MongoClient.prototype.connect = async function () {
    tracker.connects = (tracker.connects || 0) + 1;
    await new Promise((r) => setTimeout(r, 40));
    return this;
  };
  MongoClient.prototype.db = function () {
    return makeMockDb(tracker);
  };
  MongoClient.prototype.close = async function () {};

  const [db1, db2, db3] = await Promise.all([connectDB(), connectDB(), connectDB()]);
  assert.equal(db1, db2);
  assert.equal(db2, db3);
  assert.equal(tracker.connects, 1, 'Expected exactly one underlying MongoClient.connect call');
});

test('MongoDB: retry succeeds after an initial failed connection', async () => {
  let attempt = 0;
  const tracker = {};
  MongoClient.prototype.connect = async function () {
    attempt += 1;
    if (attempt === 1) throw new Error('temporary network blip');
    return this;
  };
  MongoClient.prototype.db = function () {
    return makeMockDb(tracker);
  };
  MongoClient.prototype.close = async function () {};

  await assert.rejects(() => connectDB(), (err) => err.statusCode === 503);
  assert.equal(isDBConnected(), false);

  const db = await connectDB();
  assert.ok(db);
  assert.equal(isDBConnected(), true);
  assert.equal(attempt, 2);
});
