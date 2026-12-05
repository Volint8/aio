/**
 * How a member's goals are scored. A lead's or admin's latest progress check-in sets a key result's figure;
 * until there is one, only verified work moves it forward.
 */

export type GoalTask = {
  id: string;
  approvalStatus: string;
  status: string;
  attachments: number;
  /** Recorded contribution to this key result. */
  actualValue: number;
};

export type GoalKeyResult = {
  id: string;
  title: string;
  metricUnit: string | null;
  targetValue: number | null;
  weight: number;
  tasks: GoalTask[];
  /** The latest progress check-in, 0-100, if a lead or admin has made one. */
  checkInPct?: number | null;
};

const isVerified = (task: GoalTask) => task.approvalStatus === 'APPROVED' && task.status !== 'CANCELLED';
const round = (n: number) => Math.round(n * 10) / 10;

/**
 * A key result with a numeric target and recorded values counts verified values against the target.
 * Otherwise it counts verified tasks against linked tasks. Capped at 100.
 */
export const scoreKeyResult = (kr: GoalKeyResult) => {
  const live = kr.tasks.filter((t) => t.status !== 'CANCELLED');
  const verified = live.filter(isVerified);
  const actual = verified.reduce((sum, t) => sum + (Number.isFinite(t.actualValue) ? t.actualValue : 0), 0);
  let progressPct = 0;
  if (typeof kr.checkInPct === 'number' && Number.isFinite(kr.checkInPct)) {
    progressPct = Math.max(0, Math.min(100, kr.checkInPct));
  } else if (kr.targetValue && kr.targetValue > 0 && actual > 0) {
    progressPct = Math.min(100, (actual / kr.targetValue) * 100);
  } else if (live.length > 0) {
    progressPct = (verified.length / live.length) * 100;
  }
  return {
    id: kr.id,
    title: kr.title,
    metricUnit: kr.metricUnit,
    targetValue: kr.targetValue,
    actualValue: round(actual),
    progressPct: Math.round(progressPct),
    taskCount: live.length,
    verifiedCount: verified.length
  };
};

/** The goal's score is the weighted average of its key results; tasks and files are counted once each. */
export const scoreGoal = (keyResults: GoalKeyResult[]) => {
  const scored = keyResults.map(scoreKeyResult);
  const weightTotal = keyResults.reduce((sum, kr) => sum + (kr.weight > 0 ? kr.weight : 1), 0);
  const progressPct = weightTotal > 0
    ? Math.round(keyResults.reduce((sum, kr, i) => sum + scored[i].progressPct * (kr.weight > 0 ? kr.weight : 1), 0) / weightTotal)
    : 0;
  const tasks = new Map<string, GoalTask>();
  for (const kr of keyResults) for (const t of kr.tasks) if (t.status !== 'CANCELLED') tasks.set(t.id, t);
  const all = [...tasks.values()];
  return {
    progressPct,
    taskCount: all.length,
    verifiedCount: all.filter(isVerified).length,
    evidenceCount: all.reduce((sum, t) => sum + t.attachments, 0),
    keyResults: scored
  };
};
