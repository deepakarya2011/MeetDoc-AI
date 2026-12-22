import { Router } from 'express';
import { z } from 'zod';
import {
  askAiAssistant,
  createActionItem,
  createFollowUpEmail,
  createMeetingSummary,
  deleteActionItem,
  getAiStatus,
  getMeetingSummary,
  listActionItems,
  updateActionItem,
} from '../controllers/aiController.js';
import { requireAuth, requireRegisteredUser } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const chatSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question.').max(1000),
  meetingId: z.string().optional(),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title is required.').max(200),
  description: z.string().trim().max(600).optional(),
  meetingId: z.string().optional(),
  assigneeName: z.string().trim().max(100).optional(),
  dueDate: z.string().nullable().optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(600).optional(),
  assigneeName: z.string().trim().max(100).optional(),
  dueDate: z.string().nullable().optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  status: z.enum(['pending', 'in_progress', 'completed']).optional(),
});

router.use(requireAuth, requireRegisteredUser);

router.get('/status', getAiStatus);
router.get('/meetings/:id/summary', getMeetingSummary);
router.post('/meetings/:id/summary', createMeetingSummary);
router.post('/meetings/:id/follow-up-email', createFollowUpEmail);
router.post('/chat', validate(chatSchema), askAiAssistant);

router.get('/action-items', listActionItems);
router.post('/action-items', validate(createTaskSchema), createActionItem);
router.patch('/action-items/:taskId', validate(updateTaskSchema), updateActionItem);
router.delete('/action-items/:taskId', deleteActionItem);

export default router;
