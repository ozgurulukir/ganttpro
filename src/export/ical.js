import { icalEsc } from '../core/format.js';
import { addDays } from '../core/date.js';
import { D } from '../render/deps.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Escape a non-TEXT property value (e.g. a YYYYMMDD date) safely. */
function propertyEsc(s) {
  return String(s ?? '').replace(/[\x00-\x1f\x7f]/g, '');
}

/**
 * Fold a single logical iCalendar content line to 75 octets (RFC 5545 §3.1).
 * Continuation lines start with a single space, which counts toward the 75.
 * Splitting on UTF-8 byte boundaries is avoided so multibyte characters stay intact.
 */
export function foldICalLine(line) {
  const chunks = [];
  let current = '';
  let bytes = 0;
  const limit = 75;
  for (const ch of line) {
    const chBytes = new TextEncoder().encode(ch).length;
    const max = chunks.length === 0 ? limit : limit - 1; // continuation leading space
    if (bytes + chBytes > max && current) {
      chunks.push(current);
      current = ch;
      bytes = chBytes;
    } else {
      current += ch;
      bytes += chBytes;
    }
  }
  if (current) chunks.push(current);
  return chunks.join('\r\n ');
}

/** Build a complete .ics string from tasks (pure; also used by unit tests). */
export function buildICalendar(tasks) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GanttPro//EN', 'CALSCALE:GREGORIAN'];
  const fmt = d => d.replace(/-/g, '');
  (tasks || []).forEach(task => {
    if (task.type === 'group') return;
    const start = task.start || task.date;
    const end = task.end || task.date;
    if (!DATE_RE.test(start || '')) return;
    // All-day DTEND is exclusive per RFC 5545 §3.6.1, so add one day.
    const dtEnd = addDays(end && DATE_RE.test(end) ? end : start, 1);
    const desc = [
      `Assignee: ${icalEsc(task.assignee || 'None')}`,
      `Progress: ${icalEsc(task.progress || 0)}%`,
      `Done: ${icalEsc(task.done ? 'Yes' : 'No')}`
    ].join('|');
    lines.push(
      'BEGIN:VEVENT',
      `DTSTART;VALUE=DATE:${fmt(propertyEsc(start))}`,
      `DTEND;VALUE=DATE:${fmt(propertyEsc(dtEnd))}`,
      `SUMMARY:${icalEsc(task.name)}`,
      `DESCRIPTION:${desc}`,
      'END:VEVENT'
    );
  });
  lines.push('END:VCALENDAR');
  return lines.map(foldICalLine).join('\r\n');
}

export function exportICalendar() {
  const { tasks } = D;
  const ics = buildICalendar(tasks);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ganttpro-export.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
