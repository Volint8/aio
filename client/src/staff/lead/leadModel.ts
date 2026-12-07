import { firstNameOf, initialsOf } from '../format';
import type { StaffOrg, StaffRole } from '../staffContext';
import { teamIdsOf } from '../taskDetailModel';
import { daysOverdue, isOpen, stateOf, type ServerTask } from '../taskModel';
import { doneDayOf } from '../tracker';
import { dateLabel } from '../week';
import type { BoardKeyResult, ReviewState, Team } from './leadApi';

/** Who is who for team leads and admins: whom they look after, who verifies what, and the lines that sum a person up. */

export type Person = {
  id: string;
  /** The membership's own id, which the member endpoints take. */
  memberId: string;
  name: string;
  first: string;
  initials: string;
  email: string;
  title: string;
  role: 'MEMBER' | 'TEAM_LEAD' | 'ADMIN';
  teamIds: string[];
  teamNames: string[];
};

type RawMember = NonNullable<StaffOrg['members']>[number] & {
  id?: string;
  primaryTeam?: { id: string; name?: string } | null;
  teams?: Array<{ id: string; name?: string }>;
};

/** Everyone in the organisation the person can see, admins included. */
export function peopleOf(org: StaffOrg | null | undefined): Person[] {
  return ((org?.members || []) as RawMember[])
    .filter((m) => m.user)
    .map((m) => {
      const name = m.user?.name || m.user?.email || 'Someone';
      const names = [m.primaryTeam?.name, ...(m.teams || []).map((t) => t.name)].filter((n): n is string => Boolean(n));
      const role = (m.role || '').toUpperCase();
      return {
        id: m.userId,
        memberId: m.id || '',
        name,
        first: firstNameOf(m.user?.name, m.user?.email),
        initials: initialsOf(name),
        email: m.user?.email || '',
        title: m.user?.jobTitle || (role === 'TEAM_LEAD' ? 'Team lead' : role === 'ADMIN' ? 'Admin' : 'Team member'),
        role: role === 'ADMIN' ? 'ADMIN' : role === 'TEAM_LEAD' ? 'TEAM_LEAD' : 'MEMBER',
        teamIds: [...teamIdsOf(m)],
        teamNames: [...new Set(names)],
      };
    });
}

const shareTeam = (a: Person, b: Person) => a.teamIds.some((id) => b.teamIds.includes(id));

/** Whether a member's team has a lead. Members without one are looked after by the admin. */
export const hasLead = (person: Person, people: Person[]) =>
  people.some((p) => p.role === 'TEAM_LEAD' && p.id !== person.id && shareTeam(p, person));

/**
 * The people on someone's "My Team" or "Team leads" page: a lead looks after the members of their teams; an admin
 * looks after the team leads, and members with no lead.
 */
export function lookedAfter(people: Person[], me: string, role: StaffRole): Person[] {
  const self = people.find((p) => p.id === me);
  if (role === 'admin') return people.filter((p) => p.role === 'TEAM_LEAD' || (p.role === 'MEMBER' && !hasLead(p, people)));
  if (role === 'lead' && self) return people.filter((p) => p.role === 'MEMBER' && shareTeam(p, self));
  return [];
}

/** Whether someone can set OKRs for, verify the work of, and remind this person. */
export const looksAfter = (people: Person[], me: string, role: StaffRole, personId: string | null | undefined) =>
  Boolean(personId) && lookedAfter(people, me, role).some((p) => p.id === personId);

/** The verifier of a person's work, for sentences: their lead's name, "your team lead", or "the admin". */
export function verifierOf(people: Person[], ownerId: string | null | undefined): { id: string | null; name: string } {
  const owner = people.find((p) => p.id === ownerId);
  if (!owner || owner.role !== 'MEMBER') return { id: null, name: 'the admin' };
  const leads = people.filter((p) => p.role === 'TEAM_LEAD' && shareTeam(p, owner));
  if (leads.length === 1) return { id: leads[0].id, name: leads[0].name };
  return leads.length ? { id: null, name: 'their team lead' } : { id: null, name: 'the admin' };
}

/** Finished work this person is the one to verify. */
export const canVerify = (task: ServerTask, people: Person[], me: string, role: StaffRole) =>
  stateOf(task) === 'submitted' && task.assigneeId !== me && looksAfter(people, me, role, task.assigneeId);

/** What's waiting for this person to verify, oldest first. */
export function verifyQueue(tasks: ServerTask[], people: Person[], me: string, role: StaffRole): ServerTask[] {
  return tasks
    .filter((t) => canVerify(t, people, me, role))
    .sort((a, b) => ((doneDayOf(a) || '') < (doneDayOf(b) || '') ? -1 : (doneDayOf(a) || '') > (doneDayOf(b) || '') ? 1 : 0));
}

const daysFrom = (from: string, to: string) =>
  Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86400000);

/** How long finished work has waited: "Submitted today", "Waiting 3 days". */
export function waitText(task: ServerTask, today: string): { text: string; long: boolean } {
  const done = doneDayOf(task);
  const days = done ? Math.max(0, daysFrom(done, today)) : 0;
  return { text: days <= 0 ? 'Submitted today' : `Waiting ${days} ${days === 1 ? 'day' : 'days'}`, long: days >= 3 };
}

export type ReviewWord = 'sent' | 'draft' | 'none';
export const reviewWordOf = (states: ReviewState[], personId: string): ReviewWord => {
  const state = states.find((s) => s.userId === personId)?.status;
  return state === 'SUBMITTED' ? 'sent' : state === 'DRAFT' ? 'draft' : 'none';
};

const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0);
export const okrAverage = (krs: Array<{ progressPct: number }>) => average(krs.map((k) => k.progressPct));

/** The line under a person's name: what's waiting, overdue, open, their OKRs and their self-review. */
export function personLine(personId: string, tasks: ServerTask[], krs: BoardKeyResult[], review: ReviewWord, today: string) {
  const own = tasks.filter((t) => t.assigneeId === personId);
  const wait = own.filter((t) => stateOf(t) === 'submitted').length;
  const over = own.filter((t) => daysOverdue(t, today) > 0).length;
  const open = own.filter((t) => isOpen(stateOf(t))).length;
  const mine = krs.filter((k) => k.assignee?.id === personId);
  const text = [
    wait ? `${wait} waiting to be verified` : '',
    over ? `${over} overdue` : '',
    `${open} open`,
    mine.length ? `OKRs ${okrAverage(mine)}%` : 'No OKRs yet',
    `self-review ${review === 'sent' ? 'sent' : review === 'draft' ? 'in progress' : 'not started'}`,
  ].filter(Boolean).join(' · ');
  return { text, alert: wait > 0 || over > 0 };
}

/** The review cycle: the organisation's dates, or the calendar year until an admin sets them. */
export function cycleOf(org: Pick<StaffOrg, 'cycleStart' | 'cycleEnd' | 'reviewDue'> | null | undefined, today: string) {
  const start = org?.cycleStart?.slice(0, 10) || `${today.slice(0, 4)}-01-01`;
  const end = org?.cycleEnd?.slice(0, 10) || `${today.slice(0, 4)}-12-31`;
  const reviewDue = org?.reviewDue?.slice(0, 10) || null;
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const withYear = (day: string) => `${dateLabel(day)} ${day.slice(0, 4)}`;
  return {
    start,
    end,
    reviewDue,
    isSet: Boolean(org?.cycleStart && org?.cycleEnd),
    /** "2026", or "2026/27" for a cycle across two years. */
    label: sameYear ? start.slice(0, 4) : `${start.slice(0, 4)}/${end.slice(2, 4)}`,
    /** The self-review cycle the API files reviews under: the year the cycle starts. */
    reviewYear: start.slice(0, 4),
    line: `${withYear(start)} – ${withYear(end)}${reviewDue ? ` · self-reviews due ${withYear(reviewDue)}` : ''}`,
    endText: withYear(end),
    reviewDueText: reviewDue ? withYear(reviewDue) : null,
  };
}

export type Draft = {
  name: string;
  kind: 'Individual appraisal' | 'Team appraisal';
  tag: string;
  thin: boolean;
  thinText: string;
  metrics: Array<{ label: string; value: string }>;
  narrative: string;
  listTitle: string;
  list: string[];
  selfText: string;
  verifiedTasks: number;
  okrProgress: number | null;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const live = (t: ServerTask) => stateOf(t) !== 'cancelled';

/**
 * An appraisal draft, worked out from the record: verified tasks, OKR progress, what's overdue and the self-review.
 * No score is given with fewer than two verified tasks, so nobody is judged on missing data.
 */
export function personDraft(person: Person, tasks: ServerTask[], krs: BoardKeyResult[], review: ReviewWord, selfText: string, today: string): Draft {
  const own = tasks.filter((t) => t.assigneeId === person.id && live(t));
  const verified = own.filter((t) => stateOf(t) === 'verified');
  const over = own.filter((t) => daysOverdue(t, today) > 0);
  const mine = krs.filter((k) => k.assignee?.id === person.id);
  const thin = verified.length < 2;
  const okr = mine.length ? okrAverage(mine) : null;
  return {
    name: person.name,
    kind: 'Individual appraisal',
    tag: (person.teamNames[0] || 'No team').toUpperCase(),
    thin,
    thinText: `Only ${plural(verified.length, 'verified task', 'verified tasks')} so far. No score is given until there are at least 2, so nobody is judged on missing data.`,
    metrics: [
      { label: 'Verified tasks', value: String(verified.length) },
      { label: 'OKR progress', value: thin || okr === null ? '—' : `${okr}%` },
      { label: 'Overdue now', value: String(over.length) },
    ],
    narrative: `${person.first} has ${plural(verified.length, 'verified task', 'verified tasks')} this cycle`
      + (mine.length ? `, and their key results average ${okr}%.` : ', and no OKRs have been set for them yet.')
      + ` ${over.length ? `${plural(over.length, 'task is', 'tasks are')} overdue.` : 'Nothing is overdue.'}`
      + ` ${review === 'sent' ? 'Their self-review is in.' : 'Their self-review hasn’t been sent yet.'}`,
    listTitle: 'VERIFIED WORK',
    list: verified.slice(0, 5).map((t) => `✓ ${t.title}${doneDayOf(t) ? ` · ${dateLabel(doneDayOf(t)!)}` : ''}`),
    selfText,
    verifiedTasks: verified.length,
    okrProgress: thin ? null : okr,
  };
}

export function teamDraft(
  team: { id: string; name: string; leadName: string; peopleIds: string[] },
  people: Person[], tasks: ServerTask[], krs: BoardKeyResult[], signedIds: Set<string>, today: string,
): Draft {
  const all = tasks.filter((t) => t.assigneeId && team.peopleIds.includes(t.assigneeId) && live(t));
  const verified = all.filter((t) => stateOf(t) === 'verified');
  const over = all.filter((t) => daysOverdue(t, today) > 0);
  const teamKrs = krs.filter((k) => k.assignee && team.peopleIds.includes(k.assignee.id));
  const okr = okrAverage(teamKrs);
  const signed = team.peopleIds.filter((id) => signedIds.has(id)).length;
  const size = team.peopleIds.length;
  return {
    name: `${team.name} team`,
    kind: 'Team appraisal',
    tag: `LEAD: ${team.leadName.toUpperCase()}`,
    thin: verified.length < 2,
    thinText: 'The team has fewer than 2 verified tasks this cycle.',
    metrics: [
      { label: 'Verified tasks', value: String(verified.length) },
      { label: 'Average OKR progress', value: `${okr}%` },
      { label: 'Individual appraisals signed', value: `${signed} of ${size}` },
    ],
    narrative: `The ${team.name} team has ${plural(verified.length, 'verified task', 'verified tasks')} and ${over.length} overdue.`
      + ` Key results average ${okr}% across ${plural(teamKrs.length, 'OKR', 'OKRs')}.`
      + ` ${signed === size ? 'Every individual appraisal is signed.' : `${size - signed} individual ${size - signed === 1 ? 'appraisal still needs' : 'appraisals still need'} signing.`}`,
    listTitle: 'PEOPLE',
    list: team.peopleIds.map((id) => {
      const p = people.find((x) => x.id === id);
      const n = tasks.filter((t) => t.assigneeId === id && stateOf(t) === 'verified').length;
      return `${p?.name || 'Someone'}${p?.role === 'TEAM_LEAD' ? ' (lead)' : ''} · ${n} verified${signedIds.has(id) ? ' · signed' : ''}`;
    }),
    selfText: '',
    verifiedTasks: verified.length,
    okrProgress: okr,
  };
}

export type Attention = { tone: 'late' | 'wait' | 'ok'; title: string; sub: string; action: string; to: string };

/** The admin's "Needs attention" list: what's worth acting on across the organisation, each with where to go. */
export function attentionItems(input: {
  queue: ServerTask[]; tasks: ServerTask[]; people: Person[]; teams: Array<{ id: string; name: string; leadName: string; peopleIds: string[] }>;
  krs: BoardKeyResult[]; readyToSign: number; seats: { used: number; cap: number } | null; today: string;
}): Attention[] {
  const { queue, tasks, people, teams, krs, readyToSign, seats, today } = input;
  const items: Attention[] = [];
  if (queue.length) {
    const oldest = queue[0];
    const who = people.find((p) => p.id === oldest.assigneeId)?.first || 'Someone';
    items.push({
      tone: 'wait',
      title: `${queue.length} team-lead ${queue.length === 1 ? 'task is' : 'tasks are'} waiting for you to verify`,
      sub: `Leads’ own work is verified by you. Oldest: ${who}, ${waitText(oldest, today).text.toLowerCase()}.`,
      action: 'Verify now', to: '/team',
    });
  }
  const waitingLong = tasks.filter((t) => stateOf(t) === 'submitted' && waitText(t, today).long);
  if (waitingLong.length) {
    items.push({
      tone: 'late',
      title: `${plural(waitingLong.length, 'finished task has', 'finished tasks have')} waited 3+ days to be verified`,
      sub: 'People can’t get credit until their work is verified. Nudge the right lead.',
      action: 'See tasks', to: '/tasks?tab=review',
    });
  }
  const worst = teams
    .map((t) => ({ t, n: tasks.filter((x) => x.assigneeId && t.peopleIds.includes(x.assigneeId) && daysOverdue(x, today) > 0).length }))
    .sort((a, b) => b.n - a.n)[0];
  if (worst && worst.n) {
    items.push({
      tone: 'late',
      title: `${worst.t.name} has ${plural(worst.n, 'overdue task', 'overdue tasks')}`,
      sub: `The most of any team. Check in with ${worst.t.leadName.split(' ')[0] || 'the lead'}.`,
      action: 'Open team', to: `/teams/${worst.t.id}`,
    });
  }
  const noOkr = people.filter((p) => p.role !== 'ADMIN' && !krs.some((k) => k.assignee?.id === p.id));
  if (noOkr.length) {
    items.push({
      tone: 'wait',
      title: `${noOkr.length} ${noOkr.length === 1 ? 'person has' : 'people have'} no OKRs`,
      sub: `${noOkr.slice(0, 6).map((p) => p.first).join(', ')}${noOkr.length > 6 ? ' and others' : ''}. Their tasks can’t count towards a goal yet.`,
      action: 'See OKRs', to: '/goals',
    });
  }
  if (readyToSign) {
    items.push({
      tone: 'ok',
      title: `${readyToSign} appraisal ${readyToSign === 1 ? 'draft is' : 'drafts are'} ready to sign off`,
      sub: 'Drafted automatically after their self-reviews came in.',
      action: 'Review', to: '/appraisals',
    });
  }
  if (seats && seats.cap > 0 && seats.used > seats.cap) {
    items.push({
      tone: 'late',
      title: `You’re past your plan’s limit: ${seats.used} people on ${seats.cap.toLocaleString()} seats`,
      sub: 'Subscribe to a bigger plan so everyone can keep signing in.',
      action: 'Subscribe', to: '/subscription',
    });
  } else if (seats && seats.cap > 0 && seats.used / seats.cap >= 0.8) {
    items.push({
      tone: 'wait',
      title: `${seats.used} of ${seats.cap.toLocaleString()} seats used on your plan`,
      sub: 'Upgrade before you add more people, so nobody is blocked from signing in.',
      action: 'See plans', to: '/subscription',
    });
  }
  return items;
}

export type TeamSummary = { id: string; name: string; leadId: string | null; leadName: string; peopleIds: string[] };

/** Teams in the shape the screens use: the lead's name, and everyone in it with the lead first. */
export function teamsOf(teams: Team[]): TeamSummary[] {
  return teams.map((t) => {
    const ids = t.members.map((m) => m.organizationMember.userId);
    const peopleIds = t.leadUserId ? [t.leadUserId, ...ids.filter((id) => id !== t.leadUserId)] : ids;
    return { id: t.id, name: t.name, leadId: t.leadUserId, leadName: t.leadUser?.name || t.leadUser?.email || 'No lead', peopleIds };
  });
}

/** Whose self-review is in and whose appraisal isn't signed yet, for "ready to sign off". */
export const readyToSign = (people: Person[], states: ReviewState[], signedIds: Set<string>) =>
  people.filter((p) => p.role !== 'ADMIN' && !signedIds.has(p.id) && states.some((s) => s.userId === p.id && s.status === 'SUBMITTED'));
