import { Router } from 'express';
import {
  exportMeetingTranscript,
  getHistoryMeetings,
  getMeetingArchive,
  searchTranscriptsGlobal,
} from '../controllers/historyController.js';
import { requireAuth, requireRegisteredUser } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRegisteredUser);

router.get('/meetings', getHistoryMeetings);
router.get('/search', searchTranscriptsGlobal);
router.get('/meetings/:id/archive', getMeetingArchive);
router.get('/meetings/:id/export', exportMeetingTranscript);

export default router;
