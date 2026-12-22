import crypto from 'node:crypto';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

function randomGroup(length) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

/**
 * Generates a human-friendly unique meeting ID like "kqp-mrzx-tva"
 */
export function generateRoomCode() {
  return `${randomGroup(3)}-${randomGroup(4)}-${randomGroup(3)}`;
}

/**
 * Generates a cryptographically secure invitation token for shareable links
 */
export function generateInviteToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function normalizeRoomCode(input = '') {
  const trimmed = String(input).trim().toLowerCase();
  // Support pasting a full invite URL or meeting URL
  const match = trimmed.match(/([a-z]{3}-[a-z]{4}-[a-z]{3})/);
  return match ? match[1] : trimmed;
}
