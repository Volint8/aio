import { describe, expect, it } from 'vitest';
import type { ServerTask } from './taskModel';
import { actionLabel, pageActions, quickActions } from './taskActions';
import {
  activityLine, evidenceHref, helpersFor, plainComment, reviewerName, teamLeadsOf, uploadProblem, type ActivityEntry,
} from './taskDetailModel';
import type { StaffOrg } from './staffContext';

const ME = 'me';
const TODAY = '2026-12-04'; // a Friday
const task = (over: Partial<ServerTask>): ServerTask => ({
  id: 't', title: 'Task', status: 'CREATED', approvalStatus: 'NOT_SUBMITTED', assigneeId: ME, createdByUserId: ME, ...over,
});

describe('quickActions', () => {
  it('to do: start, submit, move, hold, edit, duplicate, delete', () => {
    expect(quickActions(task({}), ME, TODAY)).toEqual(['start', 'submit', 'next-week', 'hold', 'edit', 'duplicate', 'delete']);
  });
  it('in progress can go back to To do', () => {
    expect(quickActions(task({ status: 'IN_PROGRESS' }), ME, TODAY)).toEqual(['submit', 'not-started', 'next-week', 'hold', 'edit', 'duplicate', 'delete']);
  });
  it('returned work can be submitted again', () => {
    expect(quickActions(task({ status: 'IN_PROGRESS', approvalStatus: 'REJECTED' }), ME, TODAY)[0]).toBe('submit');
  });
  it('on hold: resume', () => {
    expect(quickActions(task({ status: 'ON_HOLD' }), ME, TODAY)).toEqual(['resume', 'edit', 'duplicate', 'delete']);
  });
  it('submitted: withdraw or duplicate, never delete', () => {
    expect(quickActions(task({ status: 'IN_REVIEW', approvalStatus: 'PENDING' }), ME, TODAY)).toEqual(['withdraw', 'duplicate']);
  });
  it('verified: duplicate only', () => {
    expect(quickActions(task({ status: 'DONE', approvalStatus: 'APPROVED' }), ME, TODAY)).toEqual(['duplicate']);
  });
  it('a supporter can only duplicate: only the owner changes the status', () => {
    const helping = task({ assigneeId: 'ifeoma', supporterId: ME, createdByUserId: 'ifeoma' });
    expect(quickActions(helping, ME, TODAY)).toEqual(['duplicate']);
  });
  it('no "move to next week" when it is already due later', () => {
    expect(quickActions(task({ dueDate: '2026-12-10T00:00:00.000Z' }), ME, TODAY)).not.toContain('next-week');
    expect(quickActions(task({ dueDate: '2026-12-06T00:00:00.000Z' }), ME, TODAY)).toContain('next-week');
  });
  it('someone not on the task can only duplicate', () => {
    expect(quickActions(task({ assigneeId: 'x', createdByUserId: 'x' }), ME, TODAY)).toEqual(['duplicate']);
  });
});

describe('menu wording', () => {
  it('uses the design\'s words, and resubmits returned work', () => {
    expect(actionLabel('start', 'todo')).toBe('Start task');
    expect(actionLabel('submit', 'progress')).toBe('Submit for review');
    expect(actionLabel('submit', 'returned')).toBe('Resubmit for review');
    expect(actionLabel('withdraw', 'submitted')).toBe('Withdraw submission');
  });
});

describe('pageActions', () => {
  it.each([
    [{}, ['Start task', 'Edit task']],
    [{ status: 'IN_PROGRESS' }, ['Submit for review', 'Edit task', 'Put on hold']],
    [{ status: 'IN_PROGRESS', approvalStatus: 'REJECTED' }, ['Resubmit for review', 'Edit task']],
    [{ status: 'IN_REVIEW', approvalStatus: 'PENDING' }, ['Withdraw submission']],
    [{ status: 'DONE', approvalStatus: 'APPROVED' }, ['Duplicate task']],
    [{ status: 'ON_HOLD' }, ['Resume task', 'Cancel task']],
  ] as const)('%o → %o', (fields, labels) => {
    expect(pageActions(task(fields), ME, 'Chinedu Eze').map((a) => a.label)).toEqual(labels);
  });
  it('names the reviewer', () => {
    expect(pageActions(task({ status: 'IN_PROGRESS' }), ME, 'Chinedu Eze')[0].hint).toMatch(/^Chinedu Eze will be asked/);
  });
  it('nothing for someone not on the task', () => {
    expect(pageActions(task({ assigneeId: 'x' }), ME, 'Chinedu Eze')).toEqual([]);
  });
  it('nothing for a supporter: only the owner changes the status', () => {
    expect(pageActions(task({ assigneeId: 'x', supporterId: ME }), ME, 'Chinedu Eze')).toEqual([]);
  });
});

const org: StaffOrg = {
  id: 'o', name: 'Harbourline', userRole: 'MEMBER',
  members: [
    { userId: ME, role: 'MEMBER', primaryTeamId: 'ops', user: { id: ME, name: 'Tolu Adeyemi', email: 't@x' } },
    { userId: 'lead', role: 'TEAM_LEAD', teamMemberships: [{ teamId: 'ops' }], user: { id: 'lead', name: 'Chinedu Eze', email: 'c@x' } },
    { userId: 'ifeoma', role: 'MEMBER', teams: [{ id: 'ops' }], user: { id: 'ifeoma', name: 'Ifeoma Nwosu', email: 'i@x' } },
    { userId: 'other', role: 'MEMBER', primaryTeamId: 'finance', user: { id: 'other', name: 'Amaka Bello', email: 'a@x' } },
    { userId: 'admin', role: 'ADMIN', user: { id: 'admin', name: 'Adaeze', email: 'ad@x' } },
  ],
};

describe('people', () => {
  it('team lead and helpers come from shared teams', () => {
    expect(teamLeadsOf(org, ME).map((l) => l.name)).toEqual(['Chinedu Eze']);
    expect(helpersFor(org, ME).map((h) => h.name)).toEqual(['Chinedu Eze', 'Ifeoma Nwosu']);
    expect(helpersFor(org, 'admin')).toEqual([]);
  });
  it('reviewer: the team lead, else the admin', () => {
    expect(reviewerName(org, ME)).toBe('Chinedu Eze');
    expect(reviewerName(org, 'other')).toBe('your admin');
  });
});

describe('activity', () => {
  const entry = (over: Partial<ActivityEntry>): ActivityEntry => ({
    id: 'e', action: 'TASK_CREATED', createdAt: '2026-12-01T10:00:00Z', user: { id: ME, name: 'Tolu Adeyemi', email: 't@x' }, ...over,
  });
  const ctx = { me: ME, assigneeId: ME, comments: [{ id: 'c1', content: 'Looks good @[Ifeoma Nwosu](user:abc)', createdAt: '' }] };
  it('reads as sentences', () => {
    expect(activityLine(entry({}), ctx)?.text).toBe('You created this task');
    expect(activityLine(entry({ user: { id: 'lead', name: 'Chinedu Eze', email: '' } }), ctx)?.text).toBe('Chinedu created and assigned this task');
    expect(activityLine(entry({ action: 'STATUS_CHANGED', metadata: { oldStatus: 'CREATED', newStatus: 'IN_PROGRESS' } }), ctx)?.text).toBe('You started this task');
    expect(activityLine(entry({ action: 'STATUS_CHANGED', metadata: { oldStatus: 'IN_REVIEW', newStatus: 'IN_PROGRESS' } }), ctx)?.text).toBe('You withdrew this from review');
    expect(activityLine(entry({ action: 'STATUS_CHANGED', metadata: { oldStatus: 'IN_PROGRESS', newStatus: 'ON_HOLD' } }), ctx)?.text).toBe('You put this on hold');
    expect(activityLine(entry({ action: 'TASK_UPDATED', metadata: { newDueDate: '2026-12-09T00:00:00.000Z' } }), ctx)?.text).toBe('You moved the due day to Wed 9 Dec');
    expect(activityLine(entry({ action: 'TASK_UPDATED', metadata: { newApprovalStatus: 'REJECTED', approvalNotes: 'Add totals' } }), ctx)).toEqual({ text: 'You returned this', quote: 'Add totals' });
    expect(activityLine(entry({ action: 'SUBMISSION_CREATED' }), ctx)?.text).toBe('You submitted this for review');
    expect(activityLine(entry({ action: 'TASK_CREATED', description: 'Duplicated from “Old”' }), ctx)?.text).toBe('You made this from “Old”');
  });
  it('comments show their words; deleted ones are left out', () => {
    expect(activityLine(entry({ action: 'COMMENT_ADDED', metadata: { commentId: 'c1' } }), ctx)).toEqual({ text: 'You commented', quote: 'Looks good @Ifeoma Nwosu' });
    expect(activityLine(entry({ action: 'COMMENT_ADDED', metadata: { commentId: 'gone' } }), ctx)).toBeNull();
    expect(plainComment('hi @[A B](user:1) and @[C](user:2)')).toBe('hi @A B and @C');
  });
});

describe('evidence', () => {
  it('opens uploads from the API and only web links', () => {
    expect(evidenceHref({ id: '1', type: 'FILE', filePath: '/srv/app/uploads/123-4.pdf' }, 'https://api.example.com/')).toBe('https://api.example.com/uploads/123-4.pdf');
    expect(evidenceHref({ id: '1', type: 'FILE', filePath: 'C:\\app\\uploads\\a b.pdf' }, 'https://api.example.com')).toBe('https://api.example.com/uploads/a%20b.pdf');
    expect(evidenceHref({ id: '2', type: 'LINK', url: 'https://docs.example.com/x' }, '')).toBe('https://docs.example.com/x');
    expect(evidenceHref({ id: '3', type: 'LINK', url: 'javascript:alert(1)' }, '')).toBeNull();
  });
  it('checks uploads like the API', () => {
    expect(uploadProblem({ name: 'a.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(uploadProblem({ name: 'a.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 })).toMatch(/over 5 MB/);
    expect(uploadProblem({ name: 'a.zip', type: 'application/zip', size: 10 })).toMatch(/can't be uploaded/);
  });
});
