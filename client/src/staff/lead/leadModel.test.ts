import { describe, expect, it } from 'vitest';
import type { StaffOrg } from '../staffContext';
import type { ServerTask } from '../taskModel';
import type { BoardKeyResult, Team } from './leadApi';
import {
  attentionItems, canVerify, cycleOf, lookedAfter, peopleOf, personDraft, personLine, readyToSign, teamsOf, verifierOf, verifyQueue, waitText,
} from './leadModel';

const TODAY = '2026-12-04';
const member = (userId: string, name: string, role: string, teams: string[]) => ({
  id: `m-${userId}`, userId, role, primaryTeamId: teams[0] || null, teams: teams.map((id) => ({ id, name: id.toUpperCase() })),
  user: { id: userId, name, email: `${userId}@x.co` },
});
const org: StaffOrg = {
  id: 'o', name: 'Harbourline', userRole: 'ADMIN',
  members: [
    member('ada', 'Ada Obi', 'ADMIN', []),
    member('chi', 'Chinedu Eze', 'TEAM_LEAD', ['ops']),
    member('tolu', 'Tolu Adeyemi', 'MEMBER', ['ops']),
    member('kemi', 'Kemi Bello', 'MEMBER', ['fin']),
    member('sola', 'Sola Ojo', 'MEMBER', []),
  ],
};
const people = peopleOf(org);
const task = (over: Partial<ServerTask>): ServerTask => ({ id: 't', title: 'Task', status: 'CREATED', approvalStatus: 'NOT_SUBMITTED', ...over });
const submitted = (id: string, assigneeId: string, day: string) =>
  task({ id, assigneeId, status: 'IN_REVIEW', approvalStatus: 'PENDING', completedAt: `${day}T10:00:00.000Z` });
const verified = (id: string, assigneeId: string) => task({ id, assigneeId, status: 'DONE', approvalStatus: 'APPROVED', approvedAt: '2026-11-20T10:00:00.000Z' });
const kr = (id: string, assigneeId: string, progressPct: number): BoardKeyResult => ({
  id, okrId: 'okr', title: `KR ${id}`, objective: 'Objective', baseline: null, assignee: { id: assigneeId, name: assigneeId, email: '' },
  teamNames: [], progressPct, taskCount: 0, verifiedCount: 0, createdById: null, comments: [],
});

describe('who looks after whom', () => {
  it('a lead looks after the members of their teams', () => {
    expect(lookedAfter(people, 'chi', 'lead').map((p) => p.id)).toEqual(['tolu']);
  });
  it('an admin looks after team leads and members without a lead', () => {
    expect(lookedAfter(people, 'ada', 'admin').map((p) => p.id)).toEqual(['chi', 'kemi', 'sola']);
  });
  it('members look after nobody', () => {
    expect(lookedAfter(people, 'tolu', 'member')).toEqual([]);
  });
  it('names the verifier: the lead, or the admin for leads and members without one', () => {
    expect(verifierOf(people, 'tolu').name).toBe('Chinedu Eze');
    expect(verifierOf(people, 'chi').name).toBe('the admin');
    expect(verifierOf(people, 'kemi').name).toBe('the admin');
  });
  it('keeps the membership id for the member endpoints', () => {
    expect(people.find((p) => p.id === 'tolu')?.memberId).toBe('m-tolu');
  });
});

describe('verifying', () => {
  it('only submitted work from someone you look after, never your own', () => {
    expect(canVerify(submitted('a', 'tolu', '2026-12-01'), people, 'chi', 'lead')).toBe(true);
    expect(canVerify(submitted('b', 'kemi', '2026-12-01'), people, 'chi', 'lead')).toBe(false);
    expect(canVerify(submitted('c', 'chi', '2026-12-01'), people, 'chi', 'lead')).toBe(false);
    expect(canVerify(task({ assigneeId: 'tolu' }), people, 'chi', 'lead')).toBe(false);
    expect(canVerify(submitted('d', 'chi', '2026-12-01'), people, 'ada', 'admin')).toBe(true);
  });
  it('lists the oldest first', () => {
    const list = [submitted('new', 'tolu', '2026-12-03'), submitted('old', 'tolu', '2026-11-28')];
    expect(verifyQueue(list, people, 'chi', 'lead').map((t) => t.id)).toEqual(['old', 'new']);
  });
  it('says how long it has waited, and flags three days or more', () => {
    expect(waitText(submitted('a', 'tolu', TODAY), TODAY)).toEqual({ text: 'Submitted today', long: false });
    expect(waitText(submitted('a', 'tolu', '2026-12-03'), TODAY)).toEqual({ text: 'Waiting 1 day', long: false });
    expect(waitText(submitted('a', 'tolu', '2026-12-01'), TODAY)).toEqual({ text: 'Waiting 3 days', long: true });
  });
});

describe('personLine', () => {
  it('sums up what is waiting, overdue and open, the OKRs and the self-review', () => {
    const tasks = [submitted('a', 'tolu', '2026-12-01'), task({ id: 'b', assigneeId: 'tolu', dueDate: '2026-12-01T00:00:00.000Z' })];
    const line = personLine('tolu', tasks, [kr('1', 'tolu', 40), kr('2', 'tolu', 60)], 'draft', TODAY);
    expect(line.text).toBe('1 waiting to be verified · 1 overdue · 1 open · OKRs 50% · self-review in progress');
    expect(line.alert).toBe(true);
  });
  it('a quiet line when nothing needs doing', () => {
    expect(personLine('kemi', [], [], 'none', TODAY)).toEqual({ text: '0 open · No OKRs yet · self-review not started', alert: false });
  });
});

describe('cycleOf', () => {
  it('uses the calendar year until an admin sets dates', () => {
    const c = cycleOf(null, TODAY);
    expect([c.start, c.end, c.isSet, c.label, c.reviewYear]).toEqual(['2026-01-01', '2026-12-31', false, '2026', '2026']);
  });
  it('a cycle across two years, with a review date', () => {
    const c = cycleOf({ cycleStart: '2026-04-01T00:00:00.000Z', cycleEnd: '2027-03-31T00:00:00.000Z', reviewDue: '2027-03-15T00:00:00.000Z' }, TODAY);
    expect(c.label).toBe('2026/27');
    expect(c.reviewYear).toBe('2026');
    expect(c.line).toContain('self-reviews due');
  });
});

describe('personDraft', () => {
  const tolu = people.find((p) => p.id === 'tolu')!;
  it('gives no score with fewer than two verified tasks', () => {
    const d = personDraft(tolu, [verified('a', 'tolu')], [kr('1', 'tolu', 80)], 'sent', '', TODAY);
    expect(d.thin).toBe(true);
    expect(d.okrProgress).toBeNull();
    expect(d.metrics[1].value).toBe('—');
  });
  it('scores from verified work and OKRs once there is enough', () => {
    const d = personDraft(tolu, [verified('a', 'tolu'), verified('b', 'tolu')], [kr('1', 'tolu', 80)], 'sent', 'Shipped it', TODAY);
    expect(d.thin).toBe(false);
    expect(d.okrProgress).toBe(80);
    expect(d.narrative).toContain('Tolu has 2 verified tasks');
    expect(d.selfText).toBe('Shipped it');
  });
});

describe('teams and the admin dashboard', () => {
  const teams: Team[] = [{
    id: 'ops', name: 'Operations', leadUserId: 'chi', leadUser: { id: 'chi', name: 'Chinedu Eze', email: '' },
    members: [{ organizationMember: { userId: 'tolu', role: 'MEMBER', user: { id: 'tolu', name: 'Tolu', email: '' } } }],
  }];
  it('puts the lead first in a team', () => {
    expect(teamsOf(teams)[0]).toMatchObject({ leadName: 'Chinedu Eze', peopleIds: ['chi', 'tolu'] });
  });
  it('counts self-reviews that are in and not yet signed', () => {
    const states = [{ userId: 'tolu', status: 'SUBMITTED' as const, submittedAt: null }, { userId: 'kemi', status: 'SUBMITTED' as const, submittedAt: null }];
    expect(readyToSign(people, states, new Set(['kemi'])).map((p) => p.id)).toEqual(['tolu']);
  });
  it('lists what needs attention, each with somewhere to go', () => {
    const queue = [submitted('a', 'chi', '2026-11-28')];
    const items = attentionItems({
      queue, tasks: queue, people, teams: teamsOf(teams), krs: [], readyToSign: 1, seats: { used: 9, cap: 10 }, today: TODAY,
    });
    expect(items.map((i) => i.to)).toEqual(['/team', '/tasks?tab=review', '/goals', '/appraisals', '/subscription']);
  });
  it('tells an admin past the seat limit to subscribe', () => {
    const items = attentionItems({ queue: [], tasks: [], people: [], teams: [], krs: [], readyToSign: 0, seats: { used: 12, cap: 10 }, today: TODAY });
    expect(items).toEqual([expect.objectContaining({ tone: 'late', action: 'Subscribe', to: '/subscription' })]);
    expect(items[0].title).toMatch(/past your plan’s limit: 12 people on 10 seats/);
  });
});
