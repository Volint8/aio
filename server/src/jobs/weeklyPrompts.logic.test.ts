import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promptCopy, promptDue, summarize } from './weeklyPrompts.logic';

const LAGOS = 'Africa/Lagos'; // UTC+1, no daylight saving

test('Monday plan window opens at 08:30 local and closes before noon', () => {
  assert.equal(promptDue(new Date('2026-12-07T07:29:00Z'), LAGOS), null); // 08:29
  assert.equal(promptDue(new Date('2026-12-07T07:30:00Z'), LAGOS), 'PLAN'); // 08:30
  assert.equal(promptDue(new Date('2026-12-07T10:59:00Z'), LAGOS), 'PLAN'); // 11:59
  assert.equal(promptDue(new Date('2026-12-07T11:00:00Z'), LAGOS), null); // 12:00
});

test('Friday wrap-up window opens at 16:30 local and closes at 21:00', () => {
  assert.equal(promptDue(new Date('2026-12-11T15:29:00Z'), LAGOS), null);
  assert.equal(promptDue(new Date('2026-12-11T15:30:00Z'), LAGOS), 'WRAP_UP');
  assert.equal(promptDue(new Date('2026-12-11T19:59:00Z'), LAGOS), 'WRAP_UP');
  assert.equal(promptDue(new Date('2026-12-11T20:00:00Z'), LAGOS), null);
});

test('other days never prompt', () => {
  for (const iso of ['2026-12-08T09:00:00Z', '2026-12-09T16:00:00Z', '2026-12-12T09:00:00Z', '2026-12-13T16:00:00Z']) {
    assert.equal(promptDue(new Date(iso), LAGOS), null, iso);
  }
});

test('the window follows the person\'s zone', () => {
  // 08:30 Monday in New York is 13:30 UTC; in Lagos that is already 14:30 and out of window.
  const now = new Date('2026-12-07T13:30:00Z');
  assert.equal(promptDue(now, 'America/New_York'), 'PLAN');
  assert.equal(promptDue(now, LAGOS), null);
});

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

test('summarize counts open, overdue and due this week', () => {
  const now = new Date('2026-12-07T07:30:00Z'); // Monday 7 Dec in Lagos
  const counts = summarize([
    { status: 'IN_PROGRESS', approvalStatus: 'NOT_SUBMITTED', dueDate: day('2026-12-04') }, // overdue
    { status: 'CREATED', approvalStatus: 'NOT_SUBMITTED', dueDate: day('2026-12-07') }, // today
    { status: 'IN_PROGRESS', approvalStatus: 'REJECTED', dueDate: day('2026-12-13') }, // Sunday
    { status: 'CREATED', approvalStatus: 'NOT_SUBMITTED', dueDate: day('2026-12-14') }, // next week
    { status: 'ON_HOLD', approvalStatus: 'NOT_SUBMITTED', dueDate: null },
    { status: 'IN_REVIEW', approvalStatus: 'PENDING', dueDate: day('2026-12-01') }, // submitted
    { status: 'DONE', approvalStatus: 'APPROVED', dueDate: day('2026-12-01') }, // verified
    { status: 'CANCELLED', approvalStatus: 'NOT_SUBMITTED', dueDate: day('2026-12-01') }
  ], now, LAGOS);
  assert.deepEqual(counts, { open: 5, overdue: 1, dueThisWeek: 2 });
});

test('plan copy reads naturally', () => {
  assert.deepEqual(promptCopy('PLAN', 'Tolu', { open: 5, overdue: 1, dueThisWeek: 2 }), {
    title: 'Plan your week, Tolu',
    body: "2 tasks are due this week and 1 is overdue. Add anything else you'll work on.",
    link: '/tasks/plan'
  });
  assert.equal(promptCopy('PLAN', 'Tolu', { open: 1, overdue: 0, dueThisWeek: 1 }).body, "1 task is due this week. Add anything else you'll work on.");
  assert.equal(promptCopy('PLAN', 'Tolu', { open: 4, overdue: 4, dueThisWeek: 0 }).body, "4 tasks are overdue. Add anything else you'll work on.");
  assert.equal(promptCopy('PLAN', 'Tolu', { open: 1, overdue: 1, dueThisWeek: 0 }).body, "1 task is overdue. Add anything else you'll work on.");
  assert.equal(promptCopy('PLAN', 'Tolu', { open: 3, overdue: 2, dueThisWeek: 1 }).body, "1 task is due this week and 2 are overdue. Add anything else you'll work on.");
  assert.equal(promptCopy('PLAN', '', { open: 0, overdue: 0, dueThisWeek: 0 }).title, 'Plan your week');
  assert.equal(promptCopy('PLAN', '', { open: 0, overdue: 0, dueThisWeek: 0 }).body, "Nothing is due yet. Add what you'll work on this week.");
});

test('wrap-up copy reads naturally', () => {
  const copy = promptCopy('WRAP_UP', 'Tolu', { open: 4, overdue: 0, dueThisWeek: 0 });
  assert.equal(copy.title, 'Mark your tasks, Tolu');
  assert.equal(copy.body, "4 tasks are still open. Mark what you finished, and log anything you did that isn't listed.");
  assert.equal(copy.link, '/tasks/wrap-up');
  assert.equal(promptCopy('WRAP_UP', 'Tolu', { open: 0, overdue: 0, dueThisWeek: 0 }).body, "Log anything you finished this week that isn't in Apraizal yet.");
});
