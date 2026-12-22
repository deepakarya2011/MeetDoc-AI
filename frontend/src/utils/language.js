export const TRANSCRIPT_LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'english', label: 'English' },
  { value: 'hindi', label: 'Hindi' },
  { value: 'hinglish', label: 'Hinglish' },
];

const LANGUAGE_ALIASES = {
  auto: 'auto',
  'auto-detect': 'auto',
  auto_detect: 'auto',
  autodetect: 'auto',
  en: 'english',
  'en-us': 'english',
  'en-gb': 'english',
  'en-in': 'english',
  eng: 'english',
  english: 'english',
  hi: 'hindi',
  'hi-in': 'hindi',
  hin: 'hindi',
  hindi: 'hindi',
  'hi-en': 'hinglish',
  hinglish: 'hinglish',
};

export function normalizeTranscriptLanguage(value, fallback = 'auto') {
  if (value === undefined || value === null) return fallback;
  const key = String(value).trim().toLowerCase();
  return LANGUAGE_ALIASES[key] || fallback;
}
