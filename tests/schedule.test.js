/* schedule.test.js — characterization tests for the forward-pass scheduler.
   Dates use 2026-04/05 where Apr 29=Wed, 30=Thu, May 1=Labour Day (holiday),
   May 4=Mon, 6=Wed, 7=Thu, 8=Fri.  scheduleTasks MUTATES tasks in place —
   we assert the resulting start/end/date values. */
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  allGroupMembersScheduled,
  scheduleTasks,
  autoScheduleFromDeps
} from '../src/core/schedule.js';
import { loadHolidaysFromJSON } from '../src/core/calendar.js';

const holidayData = JSON.parse(
  readFileSync(new URL('../public/holidays/tw.json', import.meta.url), 'utf-8')
);
loadHolidaysFromJSON(holidayData);

/* ── allGroupMembersScheduled ── */

test('allGroupMembersScheduled — false when any child unscheduled', () => {
  const tasks = [
    { id: 'G', parent: null, type: 'group' },
    { id: 'A', parent: 'G', type: 'task' },
    { id: 'B', parent: 'G', type: 'task' }
  ];
  assert.equal(allGroupMembersScheduled(tasks, 'G', new Set()), false);
  assert.equal(allGroupMembersScheduled(tasks, 'G', new Set(['A'])), false);
  assert.equal(allGroupMembersScheduled(tasks, 'G', new Set(['A', 'B'])), true);
});

test('allGroupMembersScheduled — recurses through sub-groups', () => {
  const tasks = [
    { id: 'G', parent: null, type: 'group' },
    { id: 'G2', parent: 'G', type: 'group' },
    { id: 'C', parent: 'G2', type: 'task' }
  ];
  assert.equal(allGroupMembersScheduled(tasks, 'G', new Set()), false);
  assert.equal(allGroupMembersScheduled(tasks, 'G', new Set(['C'])), true);
});

/* ── scheduleTasks ── */

test('scheduleTasks — null projStart is a no-op', () => {
  const tasks = [{ id: 'A', parent: null, type: 'task', start: '2020-01-01', end: '2020-01-01' }];
  scheduleTasks(tasks, null);
  assert.equal(tasks[0].start, '2020-01-01'); // unchanged
});

test('scheduleTasks — FS chain schedules sequentially', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task' },
    { id: 'B', parent: null, type: 'task', deps: ['A'] },
    { id: 'C', parent: null, type: 'task', deps: ['B'] }
  ];
  scheduleTasks(tasks, '2026-05-04');
  assert.equal(tasks[0].start, '2026-05-04');
  assert.equal(tasks[0].end, '2026-05-04');
  assert.equal(tasks[1].start, '2026-05-05');
  assert.equal(tasks[1].end, '2026-05-05');
  assert.equal(tasks[2].start, '2026-05-06');
  assert.equal(tasks[2].end, '2026-05-06');
});

test('scheduleTasks — wday>1 spans multiple working days', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 3 },
    { id: 'B', parent: null, type: 'task', wday: 2, deps: ['A'] }
  ];
  scheduleTasks(tasks, '2026-05-04');
  assert.equal(tasks[0].start, '2026-05-04');
  assert.equal(tasks[0].end, '2026-05-06');
  assert.equal(tasks[1].start, '2026-05-07');
  assert.equal(tasks[1].end, '2026-05-08');
});

test('scheduleTasks — SS dependency starts when predecessor starts', () => {
  const tasks = [
    { id: 'X', parent: null, type: 'task', wday: 1 },
    { id: 'A', parent: null, type: 'task', wday: 1, deps: ['X'] },
    { id: 'B', parent: null, type: 'task', wday: 1, sdeps: ['A'] }
  ];
  scheduleTasks(tasks, '2026-04-29');
  // X: Apr29. A (FS on X): Apr30. B (SS on A): starts when A starts = Apr30
  assert.equal(tasks[1].start, '2026-04-30');
  assert.equal(tasks[2].start, '2026-04-30');
});

test('scheduleTasks — FF dependency finishes when predecessor finishes', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 3 },
    { id: 'B', parent: null, type: 'task', wday: 2, ffdeps: ['A'] }
  ];
  scheduleTasks(tasks, '2026-04-29');
  // A: Apr29..May4 (3wd skipping holiday). B FF on A → B.end = A.end = May4
  assert.equal(tasks[0].end, '2026-05-04');
  assert.equal(tasks[1].end, '2026-05-04');
});

test('scheduleTasks — milestone date from FS dep end; no-dep milestone = projStart', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 3 },
    { id: 'M', parent: null, type: 'milestone', deps: ['A'] },
    { id: 'M2', parent: null, type: 'milestone' }
  ];
  scheduleTasks(tasks, '2026-04-29');
  assert.equal(tasks[0].end, '2026-05-04');
  assert.equal(tasks[1].date, '2026-05-04'); // M = A.end
  assert.equal(tasks[2].date, '2026-04-29'); // M2 = projStart
});

test('scheduleTasks — positive FS lag pushes successor later', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 1 },
    { id: 'B', parent: null, type: 'task', wday: 1, deps: ['A'], lags: { FSA: 2 } }
  ];
  scheduleTasks(tasks, '2026-05-04');
  // A ends May4. +2 lag → May6. B starts nextWorkingDay(May6) = May7
  assert.equal(tasks[0].end, '2026-05-04');
  assert.equal(tasks[1].start, '2026-05-07');
});

test('scheduleTasks — group dependency uses group bounds', () => {
  const tasks = [
    { id: 'G', parent: null, type: 'group' },
    { id: 'A', parent: 'G', type: 'task', wday: 3 },
    { id: 'B', parent: 'G', type: 'task', wday: 1 },
    { id: 'C', parent: null, type: 'task', wday: 1, deps: ['G'] }
  ];
  scheduleTasks(tasks, '2026-05-04');
  // group bounds end = max(A.end=May6, B.end=May4) = May6
  // C starts nextWorkingDay(May6) = May7
  assert.equal(tasks[0 + 0].end || tasks.find(t => t.id === 'A').end, '2026-05-06');
  assert.equal(tasks.find(t => t.id === 'C').start, '2026-05-07');
});

test('scheduleTasks — negative FS lag overlaps predecessor (starts before pred end)', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 3 },
    { id: 'B', parent: null, type: 'task', wday: 1, deps: ['A'], lags: { FSA: -1 } }
  ];
  scheduleTasks(tasks, '2026-05-04');
  // A: May 4..May 6 (3wd). B FS lag -1 → shiftWorkingDays(nextWorkingDay(May6), -1) = May 6
  assert.equal(tasks[0].end, '2026-05-06');
  assert.equal(tasks[1].start, '2026-05-06');
  assert.equal(tasks[1].end, '2026-05-06');
});

test('scheduleTasks — negative FS lag is floored at projStart', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 10 },
    { id: 'B', parent: null, type: 'task', wday: 1, deps: ['A'], lags: { FSA: -10 } },
    { id: 'M', parent: null, type: 'milestone', deps: ['A'], lags: { FSA: -10 } }
  ];
  scheduleTasks(tasks, '2026-05-04');
  // A runs May 4..May 15 (10 working days); FS lag -10 pulls B before projStart
  // (May 18 - 10 working days = Apr 30) and the milestone before its pred end,
  // so both must be floored at projStart (May 4).
  assert.equal(tasks[0].end, '2026-05-15');
  assert.equal(tasks[1].start, '2026-05-04');
  assert.equal(tasks[1].end, '2026-05-04');
  // Milestone FS uses the predecessor-end constraint (A.end = May 15);
  // non-workday milestone dates snap forward to the next working day.
  assert.equal(tasks[2].date, '2026-05-15');
});

test('scheduleTasks — negative SS/FF/SF lags shift predecessors consistently', () => {
  const tasks = [
    { id: 'P', parent: null, type: 'task', wday: 2 },
    { id: 'A', parent: null, type: 'task', wday: 1, deps: ['P'] },
    { id: 'B', parent: null, type: 'task', wday: 1, sdeps: ['A'], lags: { SSA: -1 } },
    { id: 'C', parent: null, type: 'task', wday: 2, ffdeps: ['A'], lags: { FFA: -2 } },
    { id: 'D', parent: null, type: 'task', wday: 2, sfdeps: ['A'], lags: { SFA: -2 } }
  ];
  scheduleTasks(tasks, '2026-05-11');
  // P: May11-12; A (FS on P): May13
  assert.equal(tasks[1].start, '2026-05-13');
  // SS lag -1: shiftWorkingDays(May13, -1) = May12 (starts before A)
  assert.equal(tasks[2].start, '2026-05-12');
  // FF lag -2: shiftWorkingDays(May13, -2) = May11, 2wd → May10..May11,
  // but projStart May11 floors the start → May11..May12
  assert.equal(tasks[3].end, '2026-05-12');
  // SF lag -2: same constraint → May11..May12
  assert.equal(tasks[4].end, '2026-05-12');
});

test('scheduleTasks — milestones honour FF/SF dependencies', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', wday: 3 },
    { id: 'M1', parent: null, type: 'milestone', ffdeps: ['A'] },
    { id: 'M2', parent: null, type: 'milestone', sfdeps: ['A'] },
    { id: 'M3', parent: null, type: 'milestone', sdeps: ['A'] }
  ];
  scheduleTasks(tasks, '2026-05-04');
  // A: May 4..May 6; M1 FF → May 6; M2 SF → A.start = May 4; M3 SS → May 4
  assert.equal(tasks[0].end, '2026-05-06');
  assert.equal(tasks[1].date, '2026-05-06');
  assert.equal(tasks[2].date, '2026-05-04');
  assert.equal(tasks[3].date, '2026-05-04');
});

test('scheduleTasks — group predecessors work for SS/FF/SF dependencies', () => {
  const tasks = [
    { id: 'G', parent: null, type: 'group' },
    { id: 'A', parent: 'G', type: 'task', wday: 2 },
    { id: 'B', parent: 'G', type: 'task', wday: 1 },
    { id: 'S', parent: null, type: 'task', wday: 1, sdeps: ['G'] },
    { id: 'F', parent: null, type: 'task', wday: 1, ffdeps: ['G'] },
    { id: 'SF', parent: null, type: 'task', wday: 1, sfdeps: ['G'] }
  ];
  scheduleTasks(tasks, '2026-05-04');
  // group bounds: s = May4, e = May5 (A: May4-5, B: May4)
  assert.equal(tasks.find(t => t.id === 'S').start, '2026-05-04');
  assert.equal(tasks.find(t => t.id === 'F').start, '2026-05-05');
  assert.equal(tasks.find(t => t.id === 'SF').start, '2026-05-04');
});

/* ── autoScheduleFromDeps ── */

test('autoScheduleFromDeps — pushes task later to follow FS dep', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', start: '2026-05-04', end: '2026-05-04' },
    { id: 'B', parent: null, type: 'task', start: '2026-04-29', end: '2026-04-29', deps: ['A'] }
  ];
  autoScheduleFromDeps(tasks, tasks[1]);
  assert.equal(tasks[1].start, '2026-05-05'); // nextWorkingDay(A.end)
  assert.equal(tasks[1].end, '2026-05-05');
});

test('autoScheduleFromDeps — no change if already later than dep', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', start: '2026-05-04', end: '2026-05-04' },
    { id: 'B', parent: null, type: 'task', start: '2026-05-10', end: '2026-05-10', deps: ['A'] }
  ];
  autoScheduleFromDeps(tasks, tasks[1]);
  assert.equal(tasks[1].start, '2026-05-10'); // unchanged
});

test('autoScheduleFromDeps — milestone is a no-op', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', start: '2026-05-04', end: '2026-05-04' },
    { id: 'M', parent: null, type: 'milestone', date: '2026-01-01', deps: ['A'] }
  ];
  autoScheduleFromDeps(tasks, tasks[1]);
  assert.equal(tasks[1].date, '2026-01-01'); // unchanged
});

test('autoScheduleFromDeps — task with no deps is a no-op', () => {
  const tasks = [{ id: 'T', parent: null, type: 'task', start: '2026-04-29', end: '2026-04-29' }];
  autoScheduleFromDeps(tasks, tasks[0]);
  assert.equal(tasks[0].start, '2026-04-29'); // unchanged
});

test('autoScheduleFromDeps — prioritizes task.wday when scheduling', () => {
  const tasks = [
    { id: 'A', parent: null, type: 'task', start: '2026-05-04', end: '2026-05-04' },
    {
      id: 'B',
      parent: null,
      type: 'task',
      start: '2026-04-29',
      end: '2026-04-29',
      deps: ['A'],
      wday: 3
    }
  ];
  autoScheduleFromDeps(tasks, tasks[1]);
  // A ends May 4 -> B starts May 5, duration 3 -> ends May 7
  assert.equal(tasks[1].start, '2026-05-05');
  assert.equal(tasks[1].end, '2026-05-07');
});
