import { ObjectId } from 'mongodb';
import { COLLECTIONS, getCollection } from '../config/db.js';
import { ApiError } from '../utils/errors.js';
import { verifyToken } from '../utils/jwt.js';

export const GUEST_ID_REGEX = /^guest_[a-f0-9]{32}$/;

export function isGuestId(id) {
  return typeof id === 'string' && GUEST_ID_REGEX.test(id);
}

export function sanitizeUser(user) {
  if (!user) return null;
  if (user.isGuest || user.role === 'guest') {
    return {
      id: String(user._id || user.id),
      name: user.name,
      role: 'guest',
      isGuest: true,
      avatarUrl: '',
      preferredLanguage: user.preferredLanguage || 'auto',
      profileCompleted: true,
      settings: {
        defaultMicOn: true,
        defaultCameraOn: true,
        autoTranscribe: true,
        emailSummaries: false,
        theme: 'dark',
      },
    };
  }
  const { passwordHash, __v, googleId, avatarPublicId, tokenVersion, ...safe } = user;
  return {
    ...safe,
    isGuest: false,
    id: user._id.toString(),
    _id: undefined,
  };
}

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    let token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token && req.cookies?.meetdoc_token) {
      token = req.cookies.meetdoc_token;
    }

    if (!token) {
      console.warn('[Auth] 401 missing token', {
        path: req.path,
        hasCookie: Boolean(req.cookies?.meetdoc_token),
        hasAuthHeader: Boolean(authHeader),
      });
      throw new ApiError(401, 'Authentication required. Please sign in.');
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (err) {
      console.warn('[Auth] 401 token verify failed', {
        path: req.path,
        reason: err?.name || 'VerifyError',
      });
      throw new ApiError(401, 'Your session has expired. Please sign in again.');
    }

    // Handle temporary stateless guest session (never stored as a fake user in DB)
    if (decoded?.role === 'guest' && isGuestId(decoded?.sub)) {
      const safeName = String(decoded.name || 'Guest').trim().slice(0, 40) || 'Guest';
      req.isGuest = true;
      req.userId = decoded.sub;
      req.user = {
        _id: decoded.sub,
        id: decoded.sub,
        name: safeName,
        email: '',
        avatarUrl: '',
        role: 'guest',
        isGuest: true,
        preferredLanguage: 'auto',
        profileCompleted: true,
      };
      return next();
    }

    if (!decoded?.sub || !ObjectId.isValid(decoded.sub)) {
      throw new ApiError(401, 'Invalid session token.');
    }

    const user = await (await getCollection(COLLECTIONS.USERS)).findOne(
      { _id: new ObjectId(decoded.sub) },
      { projection: { passwordHash: 0 } }
    );

    if (!user) {
      throw new ApiError(401, 'User account not found.');
    }

    // Verify tokenVersion so password resets and explicit logouts invalidate old JWTs
    const currentVersion = Number(user.tokenVersion || 0);
    const tokenVersion = Number(decoded.tv || 0);
    if (tokenVersion !== currentVersion) {
      throw new ApiError(401, 'Your session is no longer valid. Please sign in again.');
    }

    req.isGuest = false;
    req.user = user;
    req.userId = user._id;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Blocks guest sessions from accessing registered-user-only APIs
 * (dashboard, profile/settings, cross-meeting history, AI summaries, creating/ending meetings).
 */
export function requireRegisteredUser(req, res, next) {
  if (req.isGuest || req.user?.role === 'guest') {
    return next(
      new ApiError(403, 'This feature requires a registered account. Please sign up or sign in.')
    );
  }
  return next();
}
