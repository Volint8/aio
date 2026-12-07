import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueReminders, seatLevel, summaryLines } from './dailyAlerts.logic';

test('due reminders: due tomorrow, and overdue since yesterday, open work only', () => {
  const r = dueReminders([
    { id: 'a', title: 'A', dueDay: '2026-12-07', open: true },
    { id: 'b', title: 'B', dueDay: '2026-12-05', open: true },
    { id: 'c', title: 'C', dueDay: '2026-12-07', open: false },
    { id: 'd', title: 'D', dueDay: '2026-12-01', open: true },
  ], '2026-12-06');
  assert.deepEqual(r.tomorrow.map((t) => t.id), ['a']);
  assert.deepEqual(r.overdue.map((t) => t.id), ['b']);
});

test('seat alerts at 80% and 100%', () => {
  assert.equal(seatLevel(7, 10), null);
  assert.equal(seatLevel(8, 10), 80);
  assert.equal(seatLevel(10, 10), 100);
  assert.equal(seatLevel(12, 10), 'OVER');
  assert.equal(seatLevel(3, 0), null);
});

test('Monday summary lines by role', () => {
  const base = { dueThisWeek: 2, overdue: 0, returned: 1, okrAverage: 40, toVerify: 3, appraisalsWaiting: 0, seats: { used: 9, cap: 10 } };
  assert.deepEqual(summaryLines({ role: 'MEMBER', ...base }), ['2 tasks are due this week.', '1 task was returned and needs another look.', 'Your OKRs are at 40% on average.']);
  assert.match(summaryLines({ role: 'TEAM_LEAD', ...base }).join(' '), /Your team has 3 tasks waiting/);
  assert.deepEqual(summaryLines({ role: 'ADMIN', ...base }), ['3 tasks are waiting for you to verify.', 'No appraisal drafts are waiting.', '9 of 10 seats used.']);
});

test('summaryLines: an admin over their seats is told to subscribe', () => {
  const base = { role: 'ADMIN' as const, dueThisWeek: 0, overdue: 0, returned: 0, okrAverage: null, toVerify: 0, appraisalsWaiting: 0 };
  const last = (lines: string[]) => lines[lines.length - 1];
  assert.match(last(summaryLines({ ...base, seats: { used: 12, cap: 10 } })), /over the limit\. Subscribe/);
  assert.equal(last(summaryLines({ ...base, seats: { used: 8, cap: 10 } })), '8 of 10 seats used.');
});
