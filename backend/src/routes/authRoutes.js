import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  forgotPassword,
  googleAuth,
  guestLogin,
  login,
  logout,
  me,
  resetPassword,
  signup,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const googleSchema = z.object({
  credential: z.string().min(10, 'Google credential is required.'),
});

const forgotSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
});

const resetSchema = z.object({
  token: z.string().min(10, 'Reset token is required.'),
  password: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const guestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many guest login attempts. Please try again later.' },
});

const guestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(40, 'Display name must be 40 characters or fewer.'),
});

router.post('/signup', validate(signupSchema), signup);
router.post('/login', validate(loginSchema), login);
router.post('/google', validate(googleSchema), googleAuth);
router.post('/guest', guestLimiter, validate(guestSchema), guestLogin);
router.post('/logout', logout);
router.get('/me', requireAuth, me);
router.post('/forgot-password', validate(forgotSchema), forgotPassword);
router.post('/reset-password', validate(resetSchema), resetPassword);

export default router;
