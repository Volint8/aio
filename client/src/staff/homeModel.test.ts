import { describe, expect, it } from 'vitest';
import { greetingFor, homeStats, needsYou, weeklyCard } from './homeModel';
import type { ServerTask } from './taskModel';

let n = 0;
const task = (over: Partial<ServerTask>): ServerTask => ({ id: `t${++n}`, title: `Task ${n}`, status: 'IN_PROGRESS', approvalStatus: 'NOT_SUBMITTED', ...over });
const day = (d: string) => `${d}T00:00:00.000Z`;

describe('needsYou', () => {
  it('puts returned work first, then the most overdue, then today', () => {
    const today = '2026-12-09';
    const list = [
      task({ title: 'today', dueDate: day('2026-12-09') }),
      task({ title: 'late1', dueDate: day('2026-12-08') }),
      task({ title: 'returned', approvalStatus: 'REJECTED', dueDate: day('2026-12-20') }),
      task({ title: 'late5', dueDate: day('2026-12-04') }),
      task({ title: 'future', dueDate: day('2026-12-10') }),
      task({ title: 'submitted late', status: 'IN_REVIEW', approvalStatus: 'PENDING', dueDate: day('2026-12-01') }),
      task({ title: 'paused late', status: 'ON_HOLD', dueDate: day('2026-12-01') }),
    ];
    expect(needsYou(list, today).map((t) => t.title)).toEqual(['returned', 'late5', 'late1', 'today']);
    expect(needsYou(list, today, 2)).toHaveLength(2);
  });
});

describe('homeStats', () => {
  it('counts verified work in the current month only', () => {
    const s = homeStats([
      task({}),
      task({ status: 'IN_REVIEW', approvalStatus: 'PENDING' }),
      task({ status: 'DONE', approvalStatus: 'APPROVED', approvedAt: '2026-12-02T10:00:00Z' }),
      task({ status: 'DONE', approvalStatus: 'APPROVED', approvedAt: '2026-11-28T10:00:00Z' }),
      task({ status: 'CANCELLED' }),
    ], '2026-12-09');
    expect(s).toEqual({ active: 1, submitted: 1, verifiedThisMonth: 1 });
  });
});

describe('weeklyCard', () => {
  const tasks = [
    task({ dueDate: day('2026-12-04') }), // carried over from last week
    task({ dueDate: day('2026-12-09') }), // this week
    task({ dueDate: day('2026-12-16') }), // next week
  ];
  it('offers planning on Monday', () => {
    expect(weeklyCard(tasks, '2026-12-07')).toEqual({ kind: 'plan', dueThisWeek: 1, carried: 1, nextWeek: false });
  });
  it('offers marking tasks on Friday', () => {
    expect(weeklyCard(tasks, '2026-12-11')).toEqual({ kind: 'wrap-up', open: 3 });
  });
  it('offers next week\'s plan at the weekend', () => {
    expect(weeklyCard(tasks, '2026-12-12')).toEqual({ kind: 'plan', dueThisWeek: 1, carried: 2, nextWeek: true });
  });
  it('stays quiet midweek', () => {
    expect(weeklyCard(tasks, '2026-12-09')).toBeNull();
  });
});

describe('greetingFor', () => {
  it('follows the clock', () => {
    expect([greetingFor(7), greetingFor(12), greetingFor(17)]).toEqual(['Good morning', 'Good afternoon', 'Good evening']);
  });
});
