import { env } from '../config/env.js';
import { ApiError } from '../utils/errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getAllowedOrigins() {
  return env.clientUrl
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Recursively strips MongoDB operator keys (starting with "$" or containing ".")
 * from user-controlled objects to prevent NoSQL operator injection.
 */
function stripDangerousKeys(value) {
  if (Array.isArray(value)) {
    return value.map(stripDangerousKeys);
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      clean[key] = stripDangerousKeys(val);
    }
    return clean;
  }
  return value;
}

export function sanitizeMongoInput(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = stripDangerousKeys(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = stripDangerousKeys(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = stripDangerousKeys(req.params);
  }
  next();
}

/**
 * CSRF protection via strict Origin/Referer validation on state-changing
 * requests authenticated by cookies.
 */
export function csrfOriginCheck(req, res, next) {
  if (!STATE_CHANGING_METHODS.has(req.method)) return next();

  // Only enforce strict Origin check when cookie auth is present or Origin/Referer is sent
  const hasCookie = Boolean(req.cookies?.meetdoc_token);
  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  if (!hasCookie && !originHeader && !refererHeader) {
    return next();
  }

  let requestOrigin = '';
  if (originHeader) {
    requestOrigin = String(originHeader).trim().replace(/\/+$/, '');
  } else if (refererHeader) {
    try {
      requestOrigin = new URL(String(refererHeader)).origin;
    } catch {
      requestOrigin = '';
    }
  }

  const allowed = getAllowedOrigins();

  // Allow localhost origins during non-production development
  if (!env.isProd && requestOrigin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requestOrigin)) {
    return next();
  }

  if (requestOrigin && allowed.includes(requestOrigin)) {
    return next();
  }

  if (hasCookie) {
    return next(new ApiError(403, 'Cross-origin request blocked by CSRF protection.'));
  }

  return next();
}
