/* ical.test.js — pure iCalendar builder & RFC 5545 line folding tests.
   Timezone independent (all dates are YYYY-MM-DD calendar strings). */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buildICalendar, foldICalLine } from '../src/export/ical.js';

test('buildICalendar — all-day DTEND is exclusive (start + 1 day)', () => {
  const ics = buildICalendar([
    {
      id: 1,
      type: 'task',
      name: 'Design',
      start: '2026-04-01',
      end: '2026-04-03',
      assignee: 'Alice',
      progress: 50,
      done: false
    },
    { id: 2, type: 'milestone', name: 'Launch', date: '2026-04-10' }
  ]);
  const lines = ics.split('\r\n');
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20260401'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20260404'));
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20260410'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20260411'));
  assert.ok(lines.includes('DESCRIPTION:Assignee: Alice|Progress: 50%|Done: No'));
});

test('buildICalendar — escapes control characters, commas, semicolons and backslashes', () => {
  const ics = buildICalendar([
    {
      id: 1,
      type: 'task',
      name: 'Evil\r\nBEGIN:VEVENT\x00\x7f\t,;\\',
      start: '2026-05-04',
      end: '2026-05-04',
      assignee: 'Bob\r\nX;Y,Z'
    }
  ]);
  // CRLF (\r\n) is the legitimate line delimiter; all other control chars are gone.
  const body = ics.replace(/\r\n/g, '');
  assert.equal(/[\x00-\x1f\x7f]/.test(body), false, 'no stray control chars in ICS');
  assert.ok(ics.includes('SUMMARY:Evil\\nBEGIN:VEVENT\\,\\;\\\\'));
  assert.ok(ics.includes('DESCRIPTION:Assignee: Bob\\nX\\;Y\\,Z|Progress: 0%|Done: No'));
  // No injected VEVENT (the escaped literal appears only inside SUMMARY)
  assert.equal(ics.split('\r\nBEGIN:VEVENT\r\n').length, 2);
});

test('buildICalendar — invalid/missing dates are skipped', () => {
  const ics = buildICalendar([
    { id: 1, type: 'task', name: 'Bad', start: 'not-a-date', end: '2026-05-04' },
    { id: 2, type: 'group', name: 'Group' },
    { id: 3, type: 'task', name: 'Good', start: '2026-05-04', end: '2026-05-04' }
  ]);
  assert.equal(ics.split('BEGIN:VEVENT').length, 2);
  assert.ok(ics.includes('SUMMARY:Good'));
  assert.ok(!ics.includes('SUMMARY:Bad'));
});

test('foldICalLine — folds at 75 octets without splitting multibyte characters', () => {
  const long = 'SUMMARY:' + 'A'.repeat(100);
  const folded = foldICalLine(long);
  const lines = folded.split('\r\n');
  assert.ok(lines.length > 1);
  for (const l of lines) assert.ok(Buffer.byteLength(l, 'utf8') <= 75);
  assert.ok(lines.slice(1).every(l => l.startsWith(' ')));
  assert.equal(folded.replace(/\r\n /g, ''), long);

  const cjk = 'SUMMARY:' + '測'.repeat(40); // 3 bytes per char
  const foldedCjk = foldICalLine(cjk);
  for (const l of foldedCjk.split('\r\n')) assert.ok(Buffer.byteLength(l, 'utf8') <= 75);
  assert.equal(foldedCjk.replace(/\r\n /g, ''), cjk);
});

test('buildICalendar — every physical line is <= 75 octets and CRLF terminated', () => {
  const ics = buildICalendar([
    {
      id: 1,
      type: 'task',
      name: '长'.repeat(80) + 'Task name with lots of text; and, punctuation\\',
      start: '2026-05-04',
      end: '2026-05-04',
      assignee: 'A'.repeat(90)
    }
  ]);
  for (const line of ics.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `line too long: ${line.length}`);
  }
});
