import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const JWT_ISSUER = 'meetdoc-api';

export function signToken(payload, { expiresIn = env.jwtExpiresIn } = {}) {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn,
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
  });
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
  });
}

export function getAuthCookieOptions({ maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  // On production or Vercel deployments (even preview), frontend and backend
  // live on different *.vercel.app origins (cross-site HTTPS).
  // SameSite=None; Secure; Partitioned keeps HttpOnly cookies working reliably.
  const useCrossSiteSecure = Boolean(env.isProd || env.isVercel);
  return {
    httpOnly: true,
    secure: useCrossSiteSecure,
    sameSite: useCrossSiteSecure ? 'none' : 'lax',
    ...(useCrossSiteSecure ? { partitioned: true } : {}),
    maxAge: maxAgeMs,
    path: '/',
  };
}

export function setAuthCookie(res, token, { maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  res.cookie('meetdoc_token', token, getAuthCookieOptions({ maxAgeMs }));
}

export function clearAuthCookie(res) {
  const { maxAge, ...opts } = getAuthCookieOptions();
  res.clearCookie('meetdoc_token', opts);
}
