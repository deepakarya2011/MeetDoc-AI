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

export function setAuthCookie(res, token, { maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  res.cookie('meetdoc_token', token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: maxAgeMs,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie('meetdoc_token', {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
  });
}
