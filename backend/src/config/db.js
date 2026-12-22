import { MongoClient } from 'mongodb';
import { env } from './env.js';
import { ensureIndexes } from './indexes.js';

let client = null;
let db = null;

export const COLLECTIONS = {
  USERS: 'users',
  MEETINGS: 'meetings',
  PARTICIPANTS: 'participants',
  TRANSCRIPTS: 'transcripts',
  MESSAGES: 'messages',
  RECORDINGS: 'recordings',
  AI_SUMMARIES: 'ai_summaries',
  ACTION_ITEMS: 'action_items',
  INVITATIONS: 'invitations',
  PASSWORD_RESETS: 'password_resets',
};

export async function connectDB() {
  if (db) return db;
  if (!env.mongoUri) {
    throw new Error('MONGODB_URI is not configured. Copy backend/.env.example to backend/.env and set your MongoDB Atlas URI.');
  }

  client = new MongoClient(env.mongoUri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  db = client.db(env.mongoDbName);
  await ensureIndexes(db);
  return db;
}

export function getDB() {
  if (!db) {
    const err = new Error('Database connection is not ready.');
    err.statusCode = 503;
    throw err;
  }
  return db;
}

export function getCollection(name) {
  return getDB().collection(name);
}

export function isDBConnected() {
  return Boolean(db);
}

export async function closeDB() {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}
