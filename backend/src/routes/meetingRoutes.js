import { Router } from 'express';
import { z } from 'zod';
import {
  createMeeting,
  endMeeting,
  getLiveKitToken,
  getMeetingDetail,
  getMeetingMessages,
  inviteToMeeting,
  joinMeetingByToken,
  leaveMeeting,
  listMeetings,
  sendMeetingMessage,
  updateMeeting,
} from '../controllers/meetingController.js';
import { requireAuth, requireRegisteredUser } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const createMeetingSchema = z.object({
  title: z.string().trim().min(2, 'Meeting title must be at least 2 characters.').max(120),
  description: z.string().trim().max(500).optional(),
  mode: z.enum(['instant', 'scheduled']).default('instant'),
  scheduledAt: z.string().datetime({ offset: true }).optional().or(z.string().min(1).optional()),
  isPrivate: z.boolean().optional(),
  inviteEmails: z.array(z.string().email()).max(50).optional(),
});

const updateMeetingSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  scheduledAt: z.string().min(1).optional(),
  isPrivate: z.boolean().optional(),
});

const inviteSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
});

const joinByTokenSchema = z.object({
  token: z.string().min(10, 'Invalid invitation token.'),
});

const messageSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(2000),
  invite: z.string().optional(),
});

router.use(requireAuth);

router.get('/', requireRegisteredUser, listMeetings);
router.post('/', requireRegisteredUser, validate(createMeetingSchema), createMeeting);
router.post('/join-by-token', validate(joinByTokenSchema), joinMeetingByToken);
router.get('/:id', getMeetingDetail);
router.patch('/:id', requireRegisteredUser, validate(updateMeetingSchema), updateMeeting);
router.post('/:id/invite', requireRegisteredUser, validate(inviteSchema), inviteToMeeting);
router.post('/:id/token', getLiveKitToken);
router.post('/:id/leave', leaveMeeting);
router.post('/:id/end', requireRegisteredUser, endMeeting);
router.get('/:id/messages', getMeetingMessages);
router.post('/:id/messages', validate(messageSchema), sendMeetingMessage);

export default router;
