/** Rules for what team leads and admins may do to other people's goals, reviews and appraisals. */

export type Role = 'ADMIN' | 'TEAM_LEAD' | 'MEMBER' | string;

export type PersonInOrg = { userId: string; role: Role; teamIds: string[] };

/** Teams a lead runs: the teams where they are the named lead. */
export const ledTeamIds = (teams: Array<{ id: string; leadUserId: string | null }>, userId: string) =>
  teams.filter((t) => t.leadUserId === userId).map((t) => t.id);

/**
 * Whether someone may set goals for, comment on, or remind another person.
 * Admins look after everyone except other admins; a lead looks after members of the teams they lead.
 */
export const canManagePerson = (actor: { userId: string; role: Role; ledTeamIds: string[] }, target: PersonInOrg | null | undefined) => {
  if (!target || target.userId === actor.userId || target.role === 'ADMIN') return false;
  if (actor.role === 'ADMIN') return true;
  if (actor.role !== 'TEAM_LEAD') return false;
  return target.role === 'MEMBER' && target.teamIds.some((id) => actor.ledTeamIds.includes(id));
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type CycleInput = { cycleStart?: unknown; cycleEnd?: unknown; reviewDue?: unknown };
export type Cycle = { cycleStart: Date | null; cycleEnd: Date | null; reviewDue: Date | null };

const asDay = (value: unknown): Date | null | 'bad' => {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !DAY.test(value)) return 'bad';
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? 'bad' : d;
};

/** Checks the cycle dates an admin entered: plain days, the start before the end, reviews due within the cycle. */
export function parseCycle(input: CycleInput): { cycle: Cycle } | { error: string } {
  const start = asDay(input.cycleStart);
  const end = asDay(input.cycleEnd);
  const due = input.reviewDue === undefined ? null : asDay(input.reviewDue);
  if (start === 'bad' || end === 'bad' || due === 'bad') return { error: 'Use dates like 2026-01-31.' };
  if (!start || !end) return { error: 'The cycle needs a start and an end date.' };
  if (end <= start) return { error: 'The cycle has to start before it ends.' };
  if (due && (due < start || due > end)) return { error: 'Self-reviews have to be due within the cycle.' };
  return { cycle: { cycleStart: start, cycleEnd: end, reviewDue: due } };
}

/** The dates a new goal runs for: the organisation's cycle, or else the calendar year. */
export const goalPeriod = (org: { cycleStart: Date | null; cycleEnd: Date | null }, now: Date) => {
  if (org.cycleStart && org.cycleEnd) return { periodStart: org.cycleStart, periodEnd: org.cycleEnd };
  const year = now.getUTCFullYear();
  return { periodStart: new Date(Date.UTC(year, 0, 1)), periodEnd: new Date(Date.UTC(year, 11, 31, 23, 59, 59)) };
};

const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export type NewKeyResult = { okrId: string | null; objective: string; title: string; baseline: string | null; assignedUserId: string };

/** Reads the "Set an OKR" form. A key result either supports an organisation objective or stands alone. */
export function parseNewKeyResult(body: Record<string, unknown>): { value: NewKeyResult } | { error: string } {
  const objective = clean(body.objective, 200);
  const title = clean(body.title, 300);
  const baseline = clean(body.baseline, 200) || null;
  const assignedUserId = clean(body.assignedUserId, 100);
  const okrId = clean(body.okrId, 100) || null;
  if (!assignedUserId) return { error: 'Choose who the OKR is for.' };
  if (!objective) return { error: 'Add an objective.' };
  if (!title) return { error: 'Add a key result so progress can be measured.' };
  return { value: { okrId, objective, title, baseline, assignedUserId } };
}

/** Reads a comment on a key result. */
export const parseComment = (body: Record<string, unknown>) => {
  const text = clean(body.text, 1000);
  return text ? { text } : { error: 'Write a comment first.' };
};

/** A progress check-in: a whole number from 0 to 100. */
export const parseCheckIn = (body: Record<string, unknown>) => {
  const n = typeof body.progressPct === 'number' ? body.progressPct : Number(body.progressPct);
  if (body.progressPct === undefined || body.progressPct === null || body.progressPct === '' || !Number.isFinite(n)) {
    return { error: 'Give the progress as a number from 0 to 100.' };
  }
  return { progressPct: Math.round(Math.max(0, Math.min(100, n))) };
};

export type SignOffInput = {
  subjectType: 'INDIVIDUAL' | 'TEAM';
  subjectId: string;
  cycle: string;
  summary: string;
  metrics: Array<{ label: string; value: string }>;
  verifiedTasks: number;
  okrProgress: number | null;
};

/** Reads an appraisal the admin is signing off. The figures come from the draft they were shown. */
export function parseSignOff(body: Record<string, unknown>): { value: SignOffInput } | { error: string } {
  const subjectType = body.subjectType === 'TEAM' ? 'TEAM' : body.subjectType === 'INDIVIDUAL' ? 'INDIVIDUAL' : null;
  const subjectId = clean(body.subjectId, 100);
  const cycle = clean(body.cycle, 20);
  const summary = clean(body.summary, 4000);
  if (!subjectType || !subjectId) return { error: 'Choose whose appraisal to sign off.' };
  if (!/^\d{4}(\/\d{2})?$/.test(cycle)) return { error: 'The cycle must look like 2026 or 2026/27.' };
  if (!summary) return { error: 'The appraisal has no summary to sign off.' };
  const metrics = Array.isArray(body.metrics)
    ? body.metrics
      .filter((m): m is { label: unknown; value: unknown } => Boolean(m) && typeof m === 'object')
      .map((m) => ({ label: clean(m.label, 60), value: clean(m.value, 30) }))
      .filter((m) => m.label && m.value)
      .slice(0, 6)
    : [];
  const verifiedTasks = Number.isFinite(Number(body.verifiedTasks)) ? Math.max(0, Math.round(Number(body.verifiedTasks))) : 0;
  const okrProgress = body.okrProgress === null || body.okrProgress === undefined || !Number.isFinite(Number(body.okrProgress))
    ? null
    : Math.max(0, Math.min(100, Math.round(Number(body.okrProgress))));
  return { value: { subjectType, subjectId, cycle, summary, metrics, verifiedTasks, okrProgress } };
}
