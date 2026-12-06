import { describe, expect, it } from 'vitest';
import type { ServerTask } from './taskModel';
import { comingUp, focusStats, inTab, menuHint, parseTab, timelineText } from './tracker';
import { buildDescription, cleanTitle, smartFill, writeDescription } from './taskAssist';
import { appendText, checkDraft, recordLines } from './reviewAssist';

const ME = 'me';
const TODAY = '2026-12-04';
const task = (over: Partial<ServerTask>): ServerTask => ({
  id: 't', title: 'Task', status: 'CREATED', approvalStatus: 'NOT_SUBMITTED', assigneeId: ME, ...over,
});

describe('tracker', () => {
  const todo = task({ id: 'a', dueDate: '2026-12-09T00:00:00.000Z' });
  const late = task({ id: 'b', status: 'IN_PROGRESS', dueDate: '2026-12-02T00:00:00.000Z' });
  const returned = task({ id: 'c', status: 'IN_PROGRESS', approvalStatus: 'REJECTED', dueDate: '2026-12-08T00:00:00.000Z' });
  const review = task({ id: 'd', status: 'IN_REVIEW', approvalStatus: 'PENDING', completedAt: '2026-12-03T10:00:00Z' });
  const verified = task({ id: 'e', status: 'DONE', approvalStatus: 'APPROVED', completedAt: '2026-11-20T10:00:00Z' });
  const helping = task({ id: 'f', assigneeId: 'ifeoma', supporterId: ME });

  it('tabs', () => {
    expect(inTab(helping, 'mine', ME, TODAY)).toBe(false);
    expect(inTab(helping, 'supporting', ME, TODAY)).toBe(true);
    expect(inTab(returned, 'progress', ME, TODAY)).toBe(true);
    expect(inTab(review, 'review', ME, TODAY)).toBe(true);
    expect(inTab(late, 'overdue', ME, TODAY)).toBe(true);
    expect(inTab(todo, 'overdue', ME, TODAY)).toBe(false);
    expect(parseTab('nope')).toBe('all');
    expect(parseTab('verified')).toBe('verified');
  });

  it('timeline', () => {
    expect(timelineText(review, TODAY)).toBe('Done 3 Dec');
    expect(timelineText(todo, TODAY)).toBe('9 Dec');
    expect(timelineText(task({ dueDate: '2026-12-04T00:00:00.000Z' }), TODAY)).toBe('Today');
    expect(timelineText(task({}), TODAY)).toBe('—');
  });

  it('focus cards count own work', () => {
    const stats = focusStats([todo, late, returned, review, verified], TODAY, 'Chinedu Eze');
    expect(stats.map((s) => s.value)).toEqual([3, 1, 1, 1]);
    expect(stats[1].hint).toBe('With Chinedu Eze');
    expect(stats[3].alert).toBe(true);
  });

  it('coming up: open work not yet overdue, soonest first', () => {
    const dueToday = task({ id: 'g', dueDate: '2026-12-04T00:00:00.000Z' });
    expect(comingUp([todo, late, returned, review, dueToday, task({ id: 'x' })], TODAY).map((t) => t.id)).toEqual(['g', 'c', 'a', 'x']);
  });

  it('menu hints', () => {
    expect(menuHint(task({ status: 'IN_PROGRESS' }), ME, 'Chinedu Eze')).toBe('Submitting sends it to Chinedu Eze to verify.');
    expect(menuHint(task({ assigneeId: 'x', assignee: { id: 'x', name: 'Ifeoma Nwosu', email: '' } }), ME, 'Chinedu Eze')).toMatch(/supporting Ifeoma Nwosu/);
  });
});

describe('task assistant', () => {
  const people = [{ id: 'if', name: 'Ifeoma Nwosu' }];
  const keyResults = [{ id: 'kr1', title: 'Cut onboarding from 10 days to 5', goal: 'Faster customer onboarding' }];

  it('fills the form from a sentence about finished work', () => {
    const filled = smartFill('Met Kora Foods yesterday with Ifeoma to agree their onboarding date. They picked 15 January.', { today: TODAY, people, keyResults })!;
    expect(filled.title).toBe('Met Kora Foods to agree their onboarding date');
    expect(filled.status).toBe('done');
    expect(filled.date).toBe('2026-12-03');
    expect(filled.helperId).toBe('if');
    expect(filled.krId).toBe('kr1');
    expect(filled.desc.split('\n')[0]).toBe('I met Kora Foods to agree their onboarding date on 3 Dec.');
    expect(filled.desc).toContain('What came out of it: They picked 15 January.');
    expect(filled.desc).toContain('Ifeoma supported me on this.');
  });

  it('plans future work', () => {
    const filled = smartFill('Drafting the onboarding checklist by next week. Urgent.', { today: TODAY, people: [], keyResults: [] })!;
    expect(filled.status).toBe('progress');
    expect(filled.date).toBe('2026-12-11');
    expect(filled.priority).toBe('High');
    expect(filled.desc.startsWith('I’m drafting the onboarding checklist by 11 Dec.')).toBe(true);
  });

  it('needs words to work on', () => {
    expect(smartFill('  ', { today: TODAY, people, keyResults })).toBeNull();
    expect(writeDescription({ quick: '', title: '', status: '', date: '', helperName: '', kr: undefined })).toBeNull();
    expect(writeDescription({ quick: '', title: 'Book the exam', status: 'todo', date: '', helperName: '', kr: undefined })).toMatch(/^I need to book the exam\./);
  });

  it('cleans titles', () => {
    expect(cleanTitle('I reconciled [the] invoices yesterday.')).toBe('Reconciled invoices');
    expect(buildDescription('[nothing]', { helperName: '', status: 'todo', date: '', kr: undefined })).toBe('');
  });
});

describe('self-review help', () => {
  const done = task({ id: 'v', title: 'Onboard Kora Foods', status: 'DONE', approvalStatus: 'APPROVED', completedAt: '2026-11-20T10:00:00Z' });
  it('lists the record', () => {
    expect(recordLines([done])).toEqual(['• Onboard Kora Foods (verified, finished 20 Nov)']);
    expect(appendText('Hi  ', 'More')).toBe('Hi\n\nMore');
    expect(appendText('', 'More')).toBe('More');
  });
  it('checks a draft without changing it', () => {
    const tips = checkDraft('Did things', [done]);
    expect(tips).toHaveLength(4);
    const good = 'Onboard Kora Foods went live on 15 January after 3 weeks of work with the client team. The main challenge was a delay in data from their finance team, which I chased weekly.';
    expect(checkDraft(good, [done])).toEqual(['Looks well supported. Nothing to add.']);
  });
});
