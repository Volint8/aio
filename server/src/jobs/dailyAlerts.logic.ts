/** The daily reminders and the Monday summary: when they're due and what they say. */
import { zonedParts } from '../utils/time.utils';

export const addDays = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** Daily reminders go out from 08:00 in the person's zone; the log makes sure it's once a day. */
export const dailyDue = (now: Date, timeZone: string) => zonedParts(now, timeZone).hour >= 8;

/** The Monday summary: Monday 08:00 to 11:59 in the person's zone. */
export const summaryDue = (now: Date, timeZone: string) => {
  const p = zonedParts(now, timeZone);
  return p.weekday === 1 && p.hour >= 8 && p.hour < 12;
};

export type DueTask = { id: string; title: string; dueDay: string | null; open: boolean };

/** Open tasks due tomorrow, and open tasks that went overdue today (they were due yesterday). */
export const dueReminders = (tasks: DueTask[], today: string) => {
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);
  return {
    tomorrow: tasks.filter((t) => t.open && t.dueDay === tomorrow),
    overdue: tasks.filter((t) => t.open && t.dueDay === yesterday),
  };
};

/** Which seat alert is due, if any: at 80% and at 100% of the plan. */
export const seatLevel = (used: number, cap: number): 80 | 100 | 'OVER' | null => {
  if (cap <= 0) return null;
  if (used > cap) return 'OVER';
  if (used >= cap) return 100;
  if (used / cap >= 0.8) return 80;
  return null;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type SummaryCounts = {
  role: 'MEMBER' | 'TEAM_LEAD' | 'ADMIN';
  dueThisWeek: number;
  overdue: number;
  returned: number;
  okrAverage: number | null;
  toVerify: number;
  appraisalsWaiting: number;
  seats: { used: number; cap: number } | null;
};

/** The lines of the Monday summary, by role, as the settings screen describes it. */
export const summaryLines = (c: SummaryCounts): string[] => {
  if (c.role === 'ADMIN') {
    const lines = [
      c.toVerify ? `${plural(c.toVerify, 'task is', 'tasks are')} waiting for you to verify.` : 'Nothing is waiting for you to verify.',
      c.appraisalsWaiting ? `${plural(c.appraisalsWaiting, 'appraisal draft is', 'appraisal drafts are')} ready to sign off.` : 'No appraisal drafts are waiting.',
    ];
    if (c.seats) {
      lines.push(c.seats.used > c.seats.cap
        ? `${c.seats.used} people on a ${c.seats.cap.toLocaleString('en-NG')}-seat plan: you're over the limit. Subscribe to a bigger plan.`
        : `${c.seats.used} of ${c.seats.cap.toLocaleString('en-NG')} seats used.`);
    }
    return lines;
  }
  const lines = [
    c.dueThisWeek ? `${plural(c.dueThisWeek, 'task is', 'tasks are')} due this week.` : 'Nothing is due this week.',
  ];
  if (c.overdue) lines.push(`${plural(c.overdue, 'task is', 'tasks are')} overdue.`);
  if (c.returned) lines.push(`${plural(c.returned, 'task was', 'tasks were')} returned and needs another look.`);
  if (c.role === 'TEAM_LEAD') {
    lines.push(c.toVerify ? `Your team has ${plural(c.toVerify, 'task', 'tasks')} waiting for you to verify.` : 'Nothing from your team is waiting to be verified.');
  } else if (c.okrAverage !== null) {
    lines.push(`Your OKRs are at ${c.okrAverage}% on average.`);
  }
  return lines;
};
