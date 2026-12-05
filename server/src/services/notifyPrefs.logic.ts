/**
 * Notification choices: what reaches someone as a push or an email, on top of the bell, which always shows everything.
 * Each event has a default per channel; a person's own choices override it. Quiet hours hold pushes back, never emails.
 */

export type Channel = 'push' | 'email';
export type StaffRole = 'MEMBER' | 'TEAM_LEAD' | 'ADMIN';

type EventDef = { key: string; label: string; sub: string; push: boolean; email: boolean };

const MEMBER_EVENTS: EventDef[] = [
  { key: 'verified', label: 'My work is verified or returned', sub: 'Including any note or comment left with it.', push: true, email: false },
  { key: 'assigned', label: 'I get a new task or OKR', sub: 'From your team lead or admin.', push: true, email: true },
  { key: 'due', label: 'A task is due tomorrow or overdue', sub: 'One reminder the day before, one on the day it goes overdue.', push: true, email: false },
  { key: 'comments', label: 'Someone comments on my task', sub: 'Including tasks you support.', push: true, email: false },
  { key: 'alerts', label: 'My team lead or admin sends an alert', sub: 'Short nudges sent by a person.', push: true, email: false },
  { key: 'review', label: 'Self-review and appraisal updates', sub: 'When the review opens, a week before it’s due, and when your appraisal is signed off.', push: true, email: true },
];
const LEAD_EVENTS: EventDef[] = [
  { key: 'submitted', label: 'Someone in my team submits work to verify', sub: 'Including work logged after the fact.', push: true, email: false },
  { key: 'okrtask', label: 'A task is linked to a team OKR', sub: 'So you know what’s moving each key result.', push: false, email: false },
  { key: 'teamreview', label: 'Someone in my team sends a self-review', sub: '', push: true, email: true },
  { key: 'teamoverdue', label: 'A task in my team goes overdue', sub: '', push: false, email: false },
  { key: 'okrcomment', label: 'The admin comments on a team OKR', sub: '', push: true, email: true },
];
const ADMIN_EVENTS: EventDef[] = [
  { key: 'leadsubmitted', label: 'A team lead submits work to verify', sub: 'Leads’ own work, which only you verify.', push: true, email: false },
  { key: 'appraisal', label: 'An appraisal draft is ready to sign off', sub: 'Drafted automatically from a self-review or at the end of the cycle.', push: true, email: true },
  { key: 'stuck', label: 'Work has waited 3+ days to be verified', sub: 'Sent once a day at most.', push: false, email: true },
  { key: 'seats', label: 'Seats are running low', sub: 'At 80% and 100% of your plan.', push: true, email: true },
  { key: 'billing', label: 'Invoices and payment problems', sub: 'Email only by default, so receipts are easy to file.', push: false, email: true },
];

/** The choices a person sees, for their role. */
export const eventsFor = (role: StaffRole): EventDef[] => {
  if (role === 'ADMIN') return ADMIN_EVENTS;
  if (role === 'TEAM_LEAD') return [...MEMBER_EVENTS, ...LEAD_EVENTS];
  return MEMBER_EVENTS;
};

const ALL = new Map([...MEMBER_EVENTS, ...LEAD_EVENTS, ...ADMIN_EVENTS].map((e) => [e.key, e]));

/** What a stored notification is about. Some events read differently depending on who receives them. */
export type NotifyEvent =
  | 'verified' | 'assigned' | 'due' | 'comments' | 'alerts' | 'review'
  | 'submitted' | 'okrtask' | 'selfreview' | 'teamoverdue' | 'okrcomment'
  | 'stuck' | 'seats' | 'billing';

/** The choice that governs an event for this person, or null when it always comes through. */
export const choiceFor = (event: string | null | undefined, role: StaffRole): string | null => {
  if (!event) return null;
  if (event === 'submitted') return role === 'ADMIN' ? 'leadsubmitted' : 'submitted';
  if (event === 'selfreview') return role === 'ADMIN' ? 'appraisal' : 'teamreview';
  if (event === 'okrcomment') return role === 'MEMBER' ? 'comments' : 'okrcomment';
  return ALL.has(event) ? event : null;
};

export type QuietHours = { on: boolean; from: string; to: string; weekends: boolean };
export type NotifyPrefs = {
  push: Record<string, boolean>;
  email: Record<string, boolean>;
  quiet: QuietHours;
  digest: boolean;
};

export const DEFAULT_QUIET: QuietHours = { on: false, from: '20:00', to: '07:00', weekends: true };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const bools = (value: unknown): Record<string, boolean> => {
  const out: Record<string, boolean> = {};
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (ALL.has(k) && typeof v === 'boolean') out[k] = v;
  }
  return out;
};

/** Reads stored choices, ignoring anything unknown or malformed. */
export const readPrefs = (stored: unknown): NotifyPrefs => {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  const q = (s.quiet && typeof s.quiet === 'object' ? s.quiet : {}) as Record<string, unknown>;
  return {
    push: bools(s.push),
    email: bools(s.email),
    quiet: {
      on: typeof q.on === 'boolean' ? q.on : DEFAULT_QUIET.on,
      from: typeof q.from === 'string' && TIME.test(q.from) ? q.from : DEFAULT_QUIET.from,
      to: typeof q.to === 'string' && TIME.test(q.to) ? q.to : DEFAULT_QUIET.to,
      weekends: typeof q.weekends === 'boolean' ? q.weekends : DEFAULT_QUIET.weekends,
    },
    digest: typeof s.digest === 'boolean' ? s.digest : true,
  };
};

/** Applies a change from the settings screen. Returns an error for anything it can't accept. */
export const applyPatch = (current: NotifyPrefs, body: Record<string, unknown>): NotifyPrefs | { error: string } => {
  const next: NotifyPrefs = { push: { ...current.push }, email: { ...current.email }, quiet: { ...current.quiet }, digest: current.digest };
  for (const channel of ['push', 'email'] as const) {
    const change = body[channel];
    if (change === undefined) continue;
    if (!change || typeof change !== 'object') return { error: `${channel} must be a set of choices.` };
    for (const [k, v] of Object.entries(change as Record<string, unknown>)) {
      if (!ALL.has(k)) return { error: `Unknown notification: ${k}.` };
      if (typeof v !== 'boolean') return { error: 'Each choice must be true or false.' };
      next[channel][k] = v;
    }
  }
  if (body.quiet !== undefined) {
    const q = body.quiet as Record<string, unknown>;
    if (!q || typeof q !== 'object') return { error: 'Quiet hours must be a set of choices.' };
    if (q.on !== undefined) {
      if (typeof q.on !== 'boolean') return { error: 'Quiet hours must be on or off.' };
      next.quiet.on = q.on;
    }
    for (const k of ['from', 'to'] as const) {
      if (q[k] === undefined) continue;
      if (typeof q[k] !== 'string' || !TIME.test(q[k] as string)) return { error: 'Use a time like 20:00.' };
      next.quiet[k] = q[k] as string;
    }
    if (q.weekends !== undefined) {
      if (typeof q.weekends !== 'boolean') return { error: 'Quiet weekends must be on or off.' };
      next.quiet.weekends = q.weekends;
    }
  }
  if (body.digest !== undefined) {
    if (typeof body.digest !== 'boolean') return { error: 'The Monday summary must be on or off.' };
    next.digest = body.digest;
  }
  return next;
};

/** Whether this person wants this event on this channel. Events without a choice always come through. */
export const wants = (prefs: NotifyPrefs, choice: string | null, channel: Channel) => {
  if (!choice) return channel === 'push';
  const own = prefs[channel][choice];
  if (typeof own === 'boolean') return own;
  const def = ALL.get(choice);
  return def ? def[channel] : channel === 'push';
};

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** True during quiet hours, given the wall clock in the person's zone (weekday 0 = Sunday). */
export const isQuiet = (quiet: QuietHours, local: { weekday: number; hour: number; minute: number }) => {
  if (!quiet.on) return false;
  if (quiet.weekends && (local.weekday === 0 || local.weekday === 6)) return true;
  const now = local.hour * 60 + local.minute;
  const from = minutesOf(quiet.from);
  const to = minutesOf(quiet.to);
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to;
};

/** The settings screen's view: each choice with its current value, plus quiet hours and the Monday summary. */
export const prefsView = (prefs: NotifyPrefs, role: StaffRole) => ({
  items: eventsFor(role).map((e) => ({
    key: e.key, label: e.label, sub: e.sub, push: wants(prefs, e.key, 'push'), email: wants(prefs, e.key, 'email'),
  })),
  quiet: prefs.quiet,
  digest: prefs.digest,
});
