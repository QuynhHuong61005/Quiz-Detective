import { normalizeShortAnswer } from './grading';

const BLOCKED_WORDS = [
  'dm',
  'dmm',
  'vcl',
  'vl',
  'cc',
  'clmm',
  'dit',
  'lon',
  'buoi',
  'cac',
  'cho chet',
  'ngu nhu bo',
  'mat day',
  'vo hoc',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'dick',
  'pussy',
  'nigger',
  'retard',
];

export function containsProfanity(name: string): boolean {
  const norm = normalizeShortAnswer(name, true);
  if (!norm) return false;
  const tokens = norm.split(/\s+/);
  for (const w of BLOCKED_WORDS) {
    if (w.includes(' ')) {
      if (norm.includes(w)) return true;
    } else if (tokens.includes(w)) {
      return true;
    }
  }
  return false;
}

export function sanitizeDisplayName(name: string): {
  cleanName: string;
  flagged: boolean;
  error?: string;
} {
  const trimmed = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (trimmed.length < 1) {
    return { cleanName: '', flagged: false, error: 'Vui lòng nhập tên hiển thị.' };
  }
  if (trimmed.length > 28) {
    return {
      cleanName: trimmed.slice(0, 28),
      flagged: containsProfanity(trimmed.slice(0, 28)),
    };
  }
  const flagged = containsProfanity(trimmed);
  return { cleanName: trimmed, flagged };
}
