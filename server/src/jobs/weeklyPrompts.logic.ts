import { localDayKey, weekKeyOf, zonedParts } from '../utils/time.utils';

export type PromptKind = 'PLAN' | 'WRAP_UP';

/** Monday 08:30–11:59 for planning and Friday 16:30–20:59 for wrapping up, in the person's own zone.
 *  The window is wide so a restart or a slow tick never skips the week; the log makes sure it is sent once. */
export const promptDue = (now: Date, timeZone: string): PromptKind | null => {
  const p = zonedParts(now, timeZone);
  const minutes = p.hour * 60 + p.minute;
  if (p.weekday === 1 && minutes >= 8 * 60 + 30 && minutes < 12 * 60) return 'PLAN';
  if (p.weekday === 5 && minutes >= 16 * 60 + 30 && minutes < 21 * 60) return 'WRAP_UP';
  return null;
};

export type PromptTask = { status: string; approvalStatus: string; dueDate: Date | null };

/** Same rule as the staff app: still on the person's plate (not submitted, verified or cancelled). */
export const isActiveTask = (task: PromptTask) =>
  task.approvalStatus !== 'APPROVED' && !['CANCELLED', 'IN_REVIEW', 'COMPLETED', 'DONE'].includes(task.status);

const addDays = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
};

/** Counts for the message. Due dates are calendar days, so their stored UTC date is compared with the local date. */
export const summarize = (tasks: PromptTask[], now: Date, timeZone: string) => {
  const today = localDayKey(now, timeZone);
  const weekEnd = addDays(weekKeyOf(now, timeZone), 6); // Sunday
  let open = 0;
  let overdue = 0;
  let dueThisWeek = 0;
  for (const task of tasks) {
    if (!isActiveTask(task)) continue;
    open += 1;
    if (!task.dueDate) continue;
    const due = task.dueDate.toISOString().slice(0, 10);
    if (due < today) overdue += 1;
    else if (due <= weekEnd) dueThisWeek += 1;
  }
  return { open, overdue, dueThisWeek };
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const promptCopy = (kind: PromptKind, firstName: string, counts: ReturnType<typeof summarize>) => {
  const name = firstName ? `, ${firstName}` : '';
  if (kind === 'PLAN') {
    const parts: string[] = [];
    if (counts.dueThisWeek) parts.push(`${plural(counts.dueThisWeek, 'task is', 'tasks are')} due this week`);
    if (counts.overdue) {
      parts.push(counts.dueThisWeek ? `${plural(counts.overdue, 'is', 'are')} overdue` : `${plural(counts.overdue, 'task is', 'tasks are')} overdue`);
    }
    const body = parts.length
      ? `${parts.join(' and ')}. Add anything else you'll work on.`
      : `Nothing is due yet. Add what you'll work on this week.`;
    return { title: `Plan your week${name}`, body, link: '/tasks/plan' };
  }
  const body = counts.open
    ? `${plural(counts.open, 'task is', 'tasks are')} still open. Mark what you finished, and log anything you did that isn't listed.`
    : `Log anything you finished this week that isn't in Apraizal yet.`;
  return { title: `Mark your tasks${name}`, body, link: '/tasks/wrap-up' };
};
