export const SUPPORTED_LANGUAGES = ['auto', 'english', 'hindi', 'hinglish'];

const LANGUAGE_ALIASES = new Map([
  ['auto', 'auto'],
  ['auto-detect', 'auto'],
  ['auto_detect', 'auto'],
  ['autodetect', 'auto'],
  ['en', 'english'],
  ['en-us', 'english'],
  ['en-gb', 'english'],
  ['en-in', 'english'],
  ['eng', 'english'],
  ['english', 'english'],
  ['hi', 'hindi'],
  ['hi-in', 'hindi'],
  ['hin', 'hindi'],
  ['hindi', 'hindi'],
  ['hi-en', 'hinglish'],
  ['hinglish', 'hinglish'],
]);

/**
 * Normalize a transcript/preference language value to one of:
 *   'auto' | 'english' | 'hindi' | 'hinglish'
 * Returns null if the value is unsupported.
 */
export function normalizeLanguage(value) {
  if (value === undefined || value === null) return null;
  const key = String(value).trim().toLowerCase();
  if (!key) return null;
  return LANGUAGE_ALIASES.get(key) || null;
}

/**
 * Build a MongoDB query matcher for a language filter so both canonical
 * names ('english', 'hindi') and legacy short codes ('en', 'hi') match.
 */
export function languageFilterQuery(value) {
  const normalized = normalizeLanguage(value);
  if (!normalized) return String(value).trim().toLowerCase();
  if (normalized === 'english') return { $in: ['english', 'en'] };
  if (normalized === 'hindi') return { $in: ['hindi', 'hi'] };
  return normalized;
}
