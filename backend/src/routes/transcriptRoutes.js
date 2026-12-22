import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  exportTranscriptTxt,
  getStreamTicket,
  getTranscripts,
  getWorkerHealth,
  saveTranscriptSegment,
  transcribeAudioChunk,
} from '../controllers/transcriptController.js';
import { requireAuth, requireRegisteredUser } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { normalizeLanguage } from '../utils/language.js';

const router = Router();

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

const languageSchema = z
  .string()
  .trim()
  .refine((val) => normalizeLanguage(val) !== null, {
    message: 'Unsupported language. Allowed values: auto, english, hindi, hinglish.',
  })
  .transform((val) => normalizeLanguage(val));

const segmentSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  language: languageSchema.optional(),
  detectedLanguage: z.string().nullable().optional(),
  startTime: z.number().min(0).optional(),
  endTime: z.number().min(0).optional(),
  isFinal: z.boolean().optional(),
  clientSegmentId: z.string().max(120).optional(),
  invite: z.string().optional(),
  source: z.string().max(40).optional(),
});

router.use(requireAuth);

router.get('/transcripts/worker-health', getWorkerHealth);
router.get('/meetings/:id/transcripts', getTranscripts);
router.post('/meetings/:id/transcripts/stream-ticket', getStreamTicket);
router.get('/meetings/:id/transcripts/export', requireRegisteredUser, exportTranscriptTxt);
router.post('/meetings/:id/transcripts', validate(segmentSchema), saveTranscriptSegment);
router.post('/meetings/:id/transcripts/chunk', audioUpload.single('audio'), transcribeAudioChunk);

export default router;
