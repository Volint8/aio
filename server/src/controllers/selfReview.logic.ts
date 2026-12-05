/** Self-review rules, kept apart from the database so they can be tested. */

export const RATINGS = ['BELOW', 'MEETS', 'STRONG', 'EXCEPTIONAL'] as const;
export type Rating = (typeof RATINGS)[number];

export const RATING_LABEL: Record<Rating, string> = {
  BELOW: 'Below expectations',
  MEETS: 'Meets expectations',
  STRONG: 'Strong',
  EXCEPTIONAL: 'Exceptional',
};

/** The manager-report ratings the appraisal generator stores, in the same words as self-reviews. */
export const APPRAISAL_RATING: Record<string, Rating> = {
  POOR: 'BELOW',
  AVERAGE: 'MEETS',
  GOOD: 'STRONG',
  EXCELLENT: 'EXCEPTIONAL',
};

export type GoalRating = {
  goalId: string;
  goalTitle: string;
  rating: Rating | null;
  achieved: string;
  blockers: string;
  evidenceIds: string[];
};

export type Reflection = { proudOf: string; differently: string; support: string };

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export const isCycle = (value: unknown): value is string => typeof value === 'string' && /^\d{4}$/.test(value);

/** Keeps only well-formed entries, one per goal, for goals the person actually has. */
export function cleanRatings(input: unknown, allowedGoalIds: Set<string>): GoalRating[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: GoalRating[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const goalId = text(r.goalId, 100);
    if (!goalId || seen.has(goalId) || !allowedGoalIds.has(goalId)) continue;
    seen.add(goalId);
    out.push({
      goalId,
      goalTitle: text(r.goalTitle, 300),
      rating: (RATINGS as readonly string[]).includes(r.rating as string) ? (r.rating as Rating) : null,
      achieved: text(r.achieved, 4000),
      blockers: text(r.blockers, 4000),
      evidenceIds: Array.isArray(r.evidenceIds) ? r.evidenceIds.filter((id): id is string => typeof id === 'string').slice(0, 50) : [],
    });
  }
  return out;
}

export function cleanReflection(input: unknown): Reflection {
  const r = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return { proudOf: text(r.proudOf, 4000), differently: text(r.differently, 4000), support: text(r.support, 4000) };
}

/** What still needs doing before sending, in plain words; empty when it can be sent. */
export function missingForSubmit(goalIds: string[], ratings: GoalRating[], reflection: Reflection): string[] {
  const missing: string[] = [];
  const byGoal = new Map(ratings.map((r) => [r.goalId, r]));
  const unrated = goalIds.filter((id) => !byGoal.get(id)?.rating);
  if (unrated.length) missing.push(unrated.length === 1 ? 'Rate 1 more goal.' : `Rate ${unrated.length} more goals.`);
  const unexplained = goalIds.filter((id) => byGoal.get(id)?.rating && !byGoal.get(id)?.achieved);
  if (unexplained.length) missing.push(unexplained.length === 1 ? 'Say what you achieved on 1 goal.' : `Say what you achieved on ${unexplained.length} goals.`);
  if (!reflection.proudOf) missing.push('Answer “What are you most proud of?”');
  return missing;
}
