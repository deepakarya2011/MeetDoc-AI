import { MongoClient } from 'mongodb';
import { env } from './env.js';
import { ensureIndexes } from './indexes.js';

// Module state is retained by warm serverless instances. A global cache also
// prevents duplicate pools when this module is reloaded during development.
const CACHE_KEY = '__meetdocMongoConnection';
const cache = globalThis[CACHE_KEY] ||= { client: null, db: null, promise: null };

export const COLLECTIONS = {
  USERS: 'users', MEETINGS: 'meetings', PARTICIPANTS: 'participants',
  TRANSCRIPTS: 'transcripts', MESSAGES: 'messages', RECORDINGS: 'recordings',
  AI_SUMMARIES: 'ai_summaries', ACTION_ITEMS: 'action_items',
  INVITATIONS: 'invitations', PASSWORD_RESETS: 'password_resets',
};

export async function connectDB() {
  if (cache.db) return cache.db;
  if (cache.promise) return cache.promise;
  cache.promise = (async () => {
    if (!env.mongoUri) {
      const error = new Error('MONGODB_URI is not configured.');
      error.statusCode = 503;
      throw error;
    }
    const client = new MongoClient(env.mongoUri, {
      maxPoolSize: 10, minPoolSize: 0, serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 10000, socketTimeoutMS: 45000,
    });
    try {
      await client.connect();
      const db = client.db(env.mongoDbName);
      await db.command({ ping: 1 });
      await ensureIndexes(db);
      cache.client = client;
      cache.db = db;
      console.info(`[DB] MongoDB ready (database: ${env.mongoDbName})`);
      return db;
    } catch (error) {
      await client.close().catch(() => {});
      console.error('[DB] MongoDB initialization failed', {
        name: error?.name || 'Error', code: error?.code || 'unknown',
      });
      throw Object.assign(new Error('Database service is temporarily unavailable.'), { statusCode: 503, cause: error });
    }
  })();
  try { return await cache.promise; }
  finally { cache.promise = null; }
}

export async function getDB() { return connectDB(); }
export async function getCollection(name) { return (await connectDB()).collection(name); }
export function isDBConnected() { return Boolean(cache.db); }
export async function closeDB() {
  const client = cache.client;
  cache.client = null; cache.db = null; cache.promise = null;
  if (client) await client.close();
}
