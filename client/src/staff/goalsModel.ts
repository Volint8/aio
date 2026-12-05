import type { GoalSummary } from './useHomeData';

export type GoalWithCycle = GoalSummary & { status?: string; periodStart?: string | null; periodEnd?: string | null };

/** A goal's cycle is the year it starts in. */
export const cycleOf = (goal: GoalWithCycle) => (goal.periodStart ? goal.periodStart.slice(0, 4) : 'Ongoing');

/** Cycles newest first; the default is the newest one with an open goal. */
export function cyclesOf(goals: GoalWithCycle[]): { cycles: string[]; current: string | null } {
  const cycles = [...new Set(goals.map(cycleOf))].sort((a, b) => (a < b ? 1 : -1));
  const open = goals.filter((g) => (g.status || 'OPEN') === 'OPEN').map(cycleOf).sort((a, b) => (a < b ? 1 : -1));
  return { cycles, current: open[0] ?? cycles[0] ?? null };
}

type KeyResult = GoalSummary['keyResults'][number];

/** "Now 7 days · target 5", or "Not started". */
export function keyResultValue(kr: KeyResult): string {
  if (kr.targetValue == null) {
    return kr.taskCount ? `${kr.verifiedCount} of ${kr.taskCount} tasks verified` : 'Not started';
  }
  if (!kr.actualValue && !kr.verifiedCount) return 'Not started';
  const name = kr.metricUnit && kr.actualValue === 1 && /[^s]s$/.test(kr.metricUnit) ? kr.metricUnit.slice(0, -1) : kr.metricUnit;
  const unit = name ? ` ${name}` : '';
  return `Now ${kr.actualValue}${unit} · target ${kr.targetValue}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
