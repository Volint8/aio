import { describe, expect, it } from 'vitest';
import {
  compareTasks, countByStage, dayKey, dueText, goalOf, groupActive, groupOf, isMine, shortDay, stateOf, type ServerTask,
} from './taskModel';

const task = (over: Partial<ServerTask>): ServerTask => ({ id: Math.random().toString(36), title: 'Task', status: 'CREATED', approvalStatus: 'NOT_SUBMITTED', ...over });
const TODAY = '2026-12-04'; // a Friday

describe('stateOf', () => {
  it.each([
    [{ status: 'CREATED', approvalStatus: 'NOT_SUBMITTED' }, 'todo'],
    // Delegated tasks start PENDING without being submitted: still to do.
    [{ status: 'CREATED', approvalStatus: 'PENDING' }, 'todo'],
    [{ status: 'IN_PROGRESS', approvalStatus: 'NOT_SUBMITTED' }, 'progress'],
    [{ status: 'IN_PROGRESS', approvalStatus: 'REJECTED' }, 'returned'],
    [{ status: 'ON_HOLD', approvalStatus: 'NOT_SUBMITTED' }, 'hold'],
    [{ status: 'IN_REVIEW', approvalStatus: 'PENDING' }, 'submitted'],
    [{ status: 'COMPLETED', approvalStatus: 'PENDING' }, 'submitted'],
    [{ status: 'DONE', approvalStatus: 'APPROVED' }, 'verified'],
    [{ status: 'COMPLETED', approvalStatus: 'APPROVED' }, 'verified'],
    [{ status: 'CANCELLED', approvalStatus: 'APPROVED' }, 'cancelled'],
  ] as const)('%o is %s', (fields, expected) => {
    expect(stateOf(fields)).toBe(expected);
  });
});

describe('groupOf', () => {
  it('puts returned and overdue work first', () => {
    expect(groupOf(task({ status: 'IN_PROGRESS', approvalStatus: 'REJECTED', dueDate: '2026-12-20T00:00:00.000Z' }), TODAY)).toBe('attention');
    expect(groupOf(task({ status: 'IN_PROGRESS', dueDate: '2026-12-02T00:00:00.000Z' }), TODAY)).toBe('attention');
  });
  it('groups by due day', () => {
    expect(groupOf(task({ dueDate: '2026-12-04T00:00:00.000Z' }), TODAY)).toBe('today');
    expect(groupOf(task({ dueDate: '2026-12-11T00:00:00.000Z' }), TODAY)).toBe('week');
    expect(groupOf(task({ dueDate: '2026-12-12T00:00:00.000Z' }), TODAY)).toBe('later');
    expect(groupOf(task({ dueDate: null }), TODAY)).toBe('later');
  });
  it('does not call on-hold work overdue', () => {
    expect(groupOf(task({ status: 'ON_HOLD', dueDate: '2026-11-01T00:00:00.000Z' }), TODAY)).toBe('later');
  });
});

describe('groupActive', () => {
  it('leaves out submitted, verified and cancelled tasks and sorts each group', () => {
    const groups = groupActive([
      task({ title: 'B', dueDate: '2026-12-09T00:00:00.000Z' }),
      task({ title: 'A', dueDate: '2026-12-09T00:00:00.000Z', priority: 'HIGH' }),
      task({ title: 'Sent', status: 'IN_REVIEW', approvalStatus: 'PENDING' }),
      task({ title: 'Done', status: 'DONE', approvalStatus: 'APPROVED' }),
      task({ title: 'Gone', status: 'CANCELLED' }),
    ], TODAY);
    expect(groups.map((g) => [g.group, g.tasks.map((t) => t.title)])).toEqual([['week', ['A', 'B']]]);
  });
});

describe('countByStage', () => {
  it('counts the three tabs', () => {
    expect(countByStage([
      task({}), task({ status: 'ON_HOLD' }), task({ status: 'IN_REVIEW' }), task({ status: 'DONE', approvalStatus: 'APPROVED' }), task({ status: 'CANCELLED' }),
    ])).toEqual({ active: 2, submitted: 1, verified: 1 });
  });
});

describe('words', () => {
  it('describes when a task is due', () => {
    expect(dueText(task({ status: 'IN_PROGRESS', dueDate: '2026-12-02T00:00:00.000Z' }), TODAY)).toBe('2 days overdue');
    expect(dueText(task({ dueDate: '2026-12-03T00:00:00.000Z' }), TODAY)).toBe('1 day overdue');
    expect(dueText(task({ dueDate: '2026-12-04T00:00:00.000Z' }), TODAY)).toBe('Due today');
    expect(dueText(task({ dueDate: '2026-12-05T00:00:00.000Z' }), TODAY)).toBe('Due tomorrow');
    expect(dueText(task({ dueDate: '2026-12-09T00:00:00.000Z' }), TODAY)).toBe('Due Wed 9 Dec');
    expect(dueText(task({ dueDate: '2027-01-18T00:00:00.000Z' }), TODAY)).toBe('Due 18 Jan');
    expect(dueText(task({}), TODAY)).toBe('No due date');
  });
  it('formats days', () => {
    expect(shortDay('2026-12-08')).toBe('8 Dec');
    expect(dayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
  it('finds the goal a task moves', () => {
    expect(goalOf(task({ krImpacts: [{ okrKeyResult: { id: 'k', title: 'Cut onboarding', okr: { id: 'o', title: 'Faster onboarding' } } }] }))).toBe('Faster onboarding');
    expect(goalOf(task({}))).toBeNull();
  });
  it('sorts undated tasks last', () => {
    expect(compareTasks(task({ title: 'x' }), task({ title: 'y', dueDate: '2030-01-01T00:00:00.000Z' }))).toBeGreaterThan(0);
  });
});

describe('isMine', () => {
  it('keeps work I do or support and drops teammates\' work', () => {
    expect(isMine({ assigneeId: 'me', supporterId: null }, 'me')).toBe(true);
    expect(isMine({ assigneeId: 'ife', supporterId: 'me' }, 'me')).toBe(true);
    expect(isMine({ assigneeId: 'ife', supporterId: null, assignee: { id: 'ife', name: null, email: '' } }, 'me')).toBe(false);
    expect(isMine({ assigneeId: null, supporterId: null, assignee: { id: 'me', name: null, email: '' } }, 'me')).toBe(true);
    expect(isMine({ assigneeId: 'me', supporterId: null }, undefined)).toBe(false);
  });
});
