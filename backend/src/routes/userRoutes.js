import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { deleteAccount, updateProfile, uploadAvatar } from '../controllers/userController.js';
import { requireAuth, requireRegisteredUser } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { normalizeLanguage } from '../utils/language.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  organization: z.string().trim().max(100).optional(),
  bio: z.string().trim().max(300).optional(),
  preferredLanguage: z
    .string()
    .trim()
    .refine((val) => normalizeLanguage(val) !== null, {
      message: 'Unsupported language. Allowed values: auto, english, hindi, hinglish.',
    })
    .transform((val) => normalizeLanguage(val))
    .optional(),
  profileCompleted: z.boolean().optional(),
  settings: z
    .object({
      defaultMicOn: z.boolean().optional(),
      defaultCameraOn: z.boolean().optional(),
      autoTranscribe: z.boolean().optional(),
      emailSummaries: z.boolean().optional(),
      theme: z.enum(['dark', 'light']).optional(),
    })
    .optional(),
});

router.use(requireAuth, requireRegisteredUser);
router.patch('/profile', validate(profileSchema), updateProfile);
router.post('/avatar', upload.single('avatar'), uploadAvatar);
router.delete('/me', deleteAccount);

export default router;
