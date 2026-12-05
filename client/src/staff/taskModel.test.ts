import { describe, expect, it } from 'vitest';
import {
  compareTasks, daysOverdue, dayKey, isMine, stateOf, type ServerTask,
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

describe('words', () => {
  it('counts days overdue for open work only', () => {
    expect(daysOverdue(task({ status: 'IN_PROGRESS', dueDate: '2026-12-02T00:00:00.000Z' }), TODAY)).toBe(2);
    expect(daysOverdue(task({ status: 'ON_HOLD', dueDate: '2026-11-01T00:00:00.000Z' }), TODAY)).toBe(0);
    expect(daysOverdue(task({ dueDate: '2026-12-09T00:00:00.000Z' }), TODAY)).toBe(0);
  });
  it('formats days', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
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
