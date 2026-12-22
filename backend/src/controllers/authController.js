import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { COLLECTIONS, getCollection } from '../config/db.js';
import { env } from '../config/env.js';
import { sanitizeUser } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { clearAuthCookie, setAuthCookie, signToken, verifyToken } from '../utils/jwt.js';
import { comparePassword, generateResetToken, hashPassword, hashToken } from '../utils/password.js';
import { ObjectId } from 'mongodb';

const googleClient = env.googleClientId ? new OAuth2Client(env.googleClientId) : null;
const VALID_GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

// Dummy hash used to normalize login response timing when account does not exist
const DUMMY_BCRYPT_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7eL5n3d3a9x9kV1V1K8qC4N2uK6F4mO';

function buildAuthResponse(res, user, statusCode = 200) {
  const token = signToken({
    sub: user._id.toString(),
    role: user.role || 'member',
    tv: Number(user.tokenVersion || 0),
  });
  setAuthCookie(res, token);
  // JWT is issued strictly via HttpOnly cookie — never exposed in JSON body for browser XSS access
  return res.status(statusCode).json({
    success: true,
    user: sanitizeUser(user),
  });
}

export const signup = asyncHandler(async (req, res) => {
  const { name, email, password } = req.validatedBody;
  const normalizedEmail = email.trim().toLowerCase();

  const users = await getCollection(COLLECTIONS.USERS);
  const existing = await users.findOne({ email: normalizedEmail }, { projection: { _id: 1 } });
  if (existing) {
    throw new ApiError(409, 'Unable to create account with this email address.');
  }

  const now = new Date();
  const passwordHash = await hashPassword(password);

  const doc = {
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    authProvider: 'local',
    avatarUrl: '',
    avatarPublicId: null,
    role: 'member',
    tokenVersion: 0,
    jobTitle: '',
    organization: '',
    bio: '',
    preferredLanguage: 'auto',
    profileCompleted: false,
    settings: {
      defaultMicOn: true,
      defaultCameraOn: true,
      autoTranscribe: true,
      emailSummaries: true,
      theme: 'dark',
    },
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  const result = await users.insertOne(doc);
  const user = { ...doc, _id: result.insertedId };
  return buildAuthResponse(res, user, 201);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.validatedBody;
  const normalizedEmail = email.trim().toLowerCase();

  const users = await getCollection(COLLECTIONS.USERS);
  const user = await users.findOne({ email: normalizedEmail });

  // Prevent account enumeration & timing side-channels
  const hashToCheck = user?.passwordHash || DUMMY_BCRYPT_HASH;
  const isMatch = await comparePassword(password, hashToCheck);

  if (!user || !user.passwordHash || !isMatch) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  await users.updateOne(
    { _id: user._id },
    { $set: { lastLoginAt: new Date(), updatedAt: new Date() } }
  );

  return buildAuthResponse(res, user, 200);
});

export const googleAuth = asyncHandler(async (req, res) => {
  const { credential } = req.validatedBody;
  if (!googleClient || !env.googleClientId) {
    throw new ApiError(
      503,
      'Google Authentication is not configured on the server. Set GOOGLE_CLIENT_ID in backend/.env.'
    );
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: env.googleClientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw new ApiError(401, 'Invalid Google credential token.');
  }

  if (
    !payload?.email ||
    !payload.sub ||
    payload.email_verified !== true ||
    !VALID_GOOGLE_ISSUERS.has(payload.iss)
  ) {
    throw new ApiError(401, 'Google account email must be verified.');
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const users = await getCollection(COLLECTIONS.USERS);
  let user = await users.findOne({ email: normalizedEmail });
  const now = new Date();

  if (!user) {
    const doc = {
      name: String(payload.name || normalizedEmail.split('@')[0]).slice(0, 80),
      email: normalizedEmail,
      passwordHash: null,
      authProvider: 'google',
      googleId: payload.sub,
      avatarUrl: payload.picture || '',
      avatarPublicId: null,
      role: 'member',
      tokenVersion: 0,
      jobTitle: '',
      organization: '',
      bio: '',
      preferredLanguage: 'auto',
      profileCompleted: false,
      settings: {
        defaultMicOn: true,
        defaultCameraOn: true,
        autoTranscribe: true,
        emailSummaries: true,
        theme: 'dark',
      },
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };
    const result = await users.insertOne(doc);
    user = { ...doc, _id: result.insertedId };
  } else {
    // Prevent unsafe account takeover if a different Google subject tries to claim an existing account
    if (user.googleId && user.googleId !== payload.sub) {
      throw new ApiError(403, 'This email is already linked to a different Google account.');
    }
    if (user.authProvider === 'local' && !user.googleId) {
      throw new ApiError(
        409,
        'An account with this email already exists using password sign-in. Sign in with your password instead.'
      );
    }

    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          googleId: user.googleId || payload.sub,
          avatarUrl: user.avatarUrl || payload.picture || '',
          lastLoginAt: now,
          updatedAt: now,
        },
      }
    );
    user = await users.findOne({ _id: user._id });
  }

  return buildAuthResponse(res, user, 200);
});

const GUEST_SESSION_TTL = '2h';
const GUEST_COOKIE_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export const guestLogin = asyncHandler(async (req, res) => {
  // Strip control characters and collapse whitespace; never trust client-supplied id/role
  const rawName = req.validatedBody.name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (rawName.length < 2) {
    throw new ApiError(400, 'Please enter a valid display name (at least 2 characters).');
  }

  const guestId = `guest_${crypto.randomBytes(16).toString('hex')}`;
  const token = signToken(
    {
      sub: guestId,
      name: rawName,
      role: 'guest',
    },
    { expiresIn: GUEST_SESSION_TTL }
  );

  setAuthCookie(res, token, { maxAgeMs: GUEST_COOKIE_MAX_AGE_MS });

  return res.status(200).json({
    success: true,
    user: sanitizeUser({
      id: guestId,
      name: rawName,
      role: 'guest',
      isGuest: true,
    }),
  });
});

export const logout = asyncHandler(async (req, res) => {
  // Revoke existing JWT sessions server-side if a valid cookie/token is presented
  const rawToken = req.cookies?.meetdoc_token;
  if (rawToken) {
    try {
      const decoded = verifyToken(rawToken);
      if (decoded?.sub && ObjectId.isValid(decoded.sub)) {
        await (await getCollection(COLLECTIONS.USERS)).updateOne(
          { _id: new ObjectId(decoded.sub) },
          { $inc: { tokenVersion: 1 }, $set: { updatedAt: new Date() } }
        );
      }
    } catch {
      // Ignore expired/invalid tokens on logout
    }
  }
  clearAuthCookie(res);
  res.json({ success: true, message: 'Signed out successfully.' });
});

export const me = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: sanitizeUser(req.user),
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.validatedBody;
  const normalizedEmail = email.trim().toLowerCase();
  const user = await (await getCollection(COLLECTIONS.USERS)).findOne(
    { email: normalizedEmail },
    { projection: { _id: 1, authProvider: 1 } }
  );

  let devResetToken = undefined;

  if (user && user.authProvider === 'local') {
    const { raw, hash } = generateResetToken();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 mins

    // Invalidate any prior unused reset tokens for this user
    const resets = await getCollection(COLLECTIONS.PASSWORD_RESETS);
    await resets.updateMany({ userId: user._id, used: false }, { $set: { used: true } });

    await resets.insertOne({
      userId: user._id,
      email: normalizedEmail,
      tokenHash: hash,
      used: false,
      createdAt: new Date(),
      expiresAt,
    });

    if (!env.isProd) {
      devResetToken = raw;
    }
  }

  res.json({
    success: true,
    message: 'If an account exists for that email, a password reset link has been generated.',
    ...(devResetToken ? { devResetToken } : {}),
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.validatedBody;
  const tokenHash = hashToken(token);
  const resets = await getCollection(COLLECTIONS.PASSWORD_RESETS);

  const record = await resets.findOne({
    tokenHash,
    used: false,
    expiresAt: { $gt: new Date() },
  });

  if (!record) {
    throw new ApiError(400, 'Reset token is invalid or has expired.');
  }

  const passwordHash = await hashPassword(password);
  // Increment tokenVersion to immediately revoke all previously issued sessions
  await (await getCollection(COLLECTIONS.USERS)).updateOne(
    { _id: record.userId },
    {
      $set: { passwordHash, updatedAt: new Date() },
      $inc: { tokenVersion: 1 },
    }
  );
  await resets.updateOne({ _id: record._id }, { $set: { used: true } });
  clearAuthCookie(res);

  res.json({
    success: true,
    message: 'Password has been reset and existing sessions were signed out.',
  });
});
