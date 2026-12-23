/**
 * Pure formatting & color helpers.
 *
 * `dateToX` and `avColor` take their config (chart start / pixels-per-day,
 * assignee-color map) as explicit parameters; the rest are fully pure.
 *
 * Timezone-safe: dateToX uses integer day-number arithmetic.
 */

import { diffDays, parseDate } from './date.js';

/** Fallback palette for assignees without an explicit color. */
const AV_PALETTE = [
  '#5E6AD2',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#0EA5E9',
  '#EC4899',
  '#14B8A6'
];

/** Pixel x-position of a date string, relative to `chartStart` at `ppd` px/day. */
export function dateToX(str, chartStart, ppd) {
  const startStr =
    chartStart instanceof Date ? chartStart.toISOString().slice(0, 10) : String(chartStart);
  return Math.round(diffDays(str, startStr) * ppd);
}

/** Date → 'YYYY-MM-DD' string (UTC-safe). */
export function toStr(d) {
  return d.toISOString().split('T')[0];
}

/** Up to two uppercase initials from a name (first + last word, or first 2 chars). */
export function initials(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.replace(/\s/g, '').slice(0, 2).toUpperCase();
}

/** Assignee color: explicit map override, else deterministic hash → palette. */
export function avColor(name, avColors) {
  if (avColors && avColors[name]) return avColors[name];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AV_PALETTE[h % AV_PALETTE.length];
}

/** Darken a #RRGGBB hex color by `amount` (0–1) → 'rgb(...)' string. */
export function darkenColor(hex, amount = 0.35) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgb(${Math.round(r * (1 - amount))},${Math.round(g * (1 - amount))},${Math.round(b * (1 - amount))})`;
}

/** Validate a #RRGGBB hex color string. */
export function isValidHexColor(c) {
  return typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c);
}

/** Return a valid hex color or a fallback. */
export function safeColor(c, fallback = '#5E6AD2') {
  return isValidHexColor(c) ? c : fallback;
}

/** #RRGGBB hex → 'rgba(r,g,b,alpha)'. Short/invalid hex falls back to indigo. */
export function hexToRgba(hex, alpha) {
  if (!isValidHexColor(hex)) return `rgba(94,106,210,${alpha})`;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Escape HTML special characters — prevents XSS in innerHTML sinks. */
export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Escape CSV cell value and sanitize formula injection triggers (=, +, -, @, %, \t, \r). */
export function csvEsc(v) {
  v = String(v ?? '');
  if (/^\s*[=+\-@%\t\r]/.test(v)) {
    v = "'" + v;
  }
  return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

/**
 * Escape a value for an iCalendar TEXT property (RFC 5545 §3.3.11).
 * Backslashes are escaped first, then backslash-n, comma and semicolon;
 * all remaining control characters are stripped so they cannot inject CRLF
 * line breaks or corrupt the .ics stream. Line folding is handled separately
 * by the exporter (75 octets per physical line).
 */
export function icalEsc(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[,;]/g, c => '\\' + c);
}

/** Sanitize URL string — blocks dangerous schemes (javascript:, data:, vbscript:, blob:, file:)
 *  and normalizes HTML entity/URL percent obfuscation (&colon;, %3a, %0a) to prevent XSS/execution bypasses. */
export function sanitizeUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  const clean = trimmed
    .replace(/&(Tab|NewLine|#0*(9|10|13)|#x0*(9|a|d));?/gi, '')
    .replace(/%(00|09|0a|0d|20)/gi, '')
    .replace(/[\x00-\x20]/g, '')
    .replace(/(&(colon|#0*58|#x0*3a);?|%3a)/gi, ':')
    .toLowerCase();
  if (
    clean.startsWith('javascript:') ||
    clean.startsWith('data:') ||
    clean.startsWith('vbscript:') ||
    clean.startsWith('blob:') ||
    clean.startsWith('file:')
  ) {
    return '';
  }
  return trimmed;
}

/** Validate whether an avatar URL is safe (non-empty string, https protocol, no malicious scheme/obfuscation). */
export function isSafeAvatarUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  if (sanitizeUrl(url) !== url.trim()) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}
