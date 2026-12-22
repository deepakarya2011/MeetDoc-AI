import { Router } from 'express';
import { isDBConnected } from '../config/db.js';
import { env } from '../config/env.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({
    success: true,
    service: 'meetdoc-api',
    status: 'ok',
    environment: env.nodeEnv,
    database: isDBConnected() ? 'connected' : 'disconnected',
    features: {
      googleAuth: Boolean(env.googleClientId),
      cloudinary: Boolean(env.cloudinaryCloudName && env.cloudinaryApiKey),
      livekit: Boolean(env.livekitUrl && env.livekitApiKey),
      aiWorker: Boolean(env.aiWorkerUrl),
    },
    timestamp: new Date().toISOString(),
  });
});

export default router;
