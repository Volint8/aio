import { compareTasks, daysOverdue, dueDayOf, isOpen, stageOf, stateOf, type ServerTask } from './taskModel';
import { mondayOf, weekdayIndex, weekEndOf, planWeekOf } from './week';

/** Returned work first, then overdue (most overdue first), then what is due today. */
export function needsYou(tasks: ServerTask[], today: string, limit = 5): ServerTask[] {
  const rank = (t: ServerTask) => (stateOf(t) === 'returned' ? 0 : daysOverdue(t, today) > 0 ? 1 : 2);
  return tasks
    .filter((t) => {
      const state = stateOf(t);
      if (state === 'returned') return true;
      if (!isOpen(state)) return false;
      return daysOverdue(t, today) > 0 || dueDayOf(t) === today;
    })
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? daysOverdue(b, today) - daysOverdue(a, today) : 0) || compareTasks(a, b))
    .slice(0, limit);
}

/** Active and submitted now, and verified in the current calendar month. */
export function homeStats(tasks: ServerTask[], today: string) {
  const month = today.slice(0, 7);
  let active = 0;
  let submitted = 0;
  let verifiedThisMonth = 0;
  for (const t of tasks) {
    const stage = stageOf(stateOf(t));
    if (stage === 'active') active += 1;
    else if (stage === 'submitted') submitted += 1;
    else if (stage === 'verified' && (t.approvedAt || '').slice(0, 7) === month) verifiedThisMonth += 1;
  }
  return { active, submitted, verifiedThisMonth };
}

export type WeeklyCard =
  | { kind: 'plan'; dueThisWeek: number; carried: number; nextWeek: boolean }
  | { kind: 'wrap-up'; open: number };

/** Monday (and the weekend, for the week ahead) offers planning; Friday offers marking tasks. */
export function weeklyCard(tasks: ServerTask[], today: string): WeeklyCard | null {
  const day = weekdayIndex(today);
  const active = tasks.filter((t) => stageOf(stateOf(t)) === 'active');
  if (day === 4) {
    return { kind: 'wrap-up', open: active.length };
  }
  if (day === 0 || day >= 5) {
    const start = planWeekOf(today);
    const end = weekEndOf(start);
    const cutoff = start > today ? start : today;
    let dueThisWeek = 0;
    let carried = 0;
    for (const t of active) {
      const due = dueDayOf(t);
      if (!due) continue;
      if (due < cutoff && isOpen(stateOf(t))) carried += 1;
      else if (due >= start && due <= end) dueThisWeek += 1;
    }
    return { kind: 'plan', dueThisWeek, carried, nextWeek: start !== mondayOf(today) };
  }
  return null;
}

/** "Good morning" before noon, "Good afternoon" until 5pm, then "Good evening". */
export const greetingFor = (hour: number) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
