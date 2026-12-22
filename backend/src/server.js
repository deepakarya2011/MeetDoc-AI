import http from 'node:http';
import app from './app.js';
import { closeDB, connectDB } from './config/db.js';
import { env } from './config/env.js';
import { initSockets } from './sockets/index.js';

const server = http.createServer(app);
initSockets(server);

async function start() {
  try {
    await connectDB();
    console.log(`[DB] Connected to MongoDB (${env.mongoDbName})`);
  } catch (err) {
    console.warn(`[DB] Warning: ${err.message}`);
    console.warn('[DB] Server will still start for health checks. Set MONGODB_URI in backend/.env to enable API persistence.');
  }

  server.listen(env.port, () => {
    console.log(`[Server] MeetDoc AI API running on http://localhost:${env.port}`);
  });
}

async function shutdown(signal) {
  console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await closeDB();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
