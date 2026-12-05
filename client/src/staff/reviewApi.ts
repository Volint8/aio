import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import type { GoalWithCycle } from './goalsModel';
import { cycleOf, cyclesOf } from './goalsModel';

export const RATINGS = [
  { value: 'BELOW', label: 'Below expectations', help: 'Missed most of what was planned.' },
  { value: 'MEETS', label: 'Meets expectations', help: 'Delivered what was planned.' },
  { value: 'STRONG', label: 'Strong', help: 'Delivered more than planned, or did it better.' },
  { value: 'EXCEPTIONAL', label: 'Exceptional', help: 'Far beyond what was planned; a clear example to others.' },
] as const;
export type RatingValue = (typeof RATINGS)[number]['value'];
export const ratingLabel = (value: string | null | undefined) => RATINGS.find((r) => r.value === value)?.label || '';

export type GoalRating = { goalId: string; goalTitle?: string; rating: RatingValue | null; achieved: string; blockers: string; evidenceIds: string[] };
export type Reflection = { proudOf: string; differently: string; support: string };
export type SelfReview = { id: string; cycle: string; status: 'DRAFT' | 'SUBMITTED'; ratings: GoalRating[]; reflection: Reflection; submittedAt: string | null; updatedAt: string };
export type PastAppraisal = { id: string; cycle: string; rating: string | null; ratingLabel: string | null; reviewedBy: string | null; date: string };
export type ReviewInfo = {
  cycle: string;
  dueDate: string | null;
  review: SelfReview | null;
  goalIds: string[];
  reviewers: Array<{ id: string; name: string }>;
  lastRating: PastAppraisal | null;
  pastAppraisals: PastAppraisal[];
  pastSelfReviews: Array<{ id: string; cycle: string; submittedAt: string }>;
};

/** The goals and self-review for the cycle the person is in now (the newest one with open goals). */
export function useSelfReview(orgId: string | undefined) {
  const [goals, setGoals] = useState<GoalWithCycle[]>([]);
  const [info, setInfo] = useState<ReviewInfo | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get(`/orgs/${orgId}/my-goals`, { params: { cycles: 'all' } });
        const all: GoalWithCycle[] = Array.isArray(res.data) ? res.data : [];
        const cycle = cyclesOf(all).current;
        const year = cycle && /^\d{4}$/.test(cycle) ? cycle : String(new Date().getFullYear());
        const review = await api.get(`/orgs/${orgId}/self-review`, { params: { cycle: year } });
        if (cancelled) return;
        const data: ReviewInfo = review.data;
        // Keep the server's order of the cycle's goals.
        const inCycle = all.filter((g) => cycleOf(g) === year);
        const order = new Map(data.goalIds.map((id, i) => [id, i]));
        setGoals(inCycle.filter((g) => order.has(g.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!));
        setInfo(data);
        setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId, attempt]);

  const save = useCallback(async (ratings: GoalRating[], reflection: Reflection) => {
    if (!orgId || !info) return;
    const res = await api.put(`/orgs/${orgId}/self-review`, { cycle: info.cycle, ratings, reflection });
    setInfo((prev) => (prev ? { ...prev, review: res.data } : prev));
  }, [orgId, info]);

  const submit = useCallback(async () => {
    if (!orgId || !info) return;
    const res = await api.post(`/orgs/${orgId}/self-review/submit`, { cycle: info.cycle });
    setInfo((prev) => (prev ? { ...prev, review: res.data } : prev));
  }, [orgId, info]);

  return { goals, info, state, retry: () => { setState('loading'); setAttempt((n) => n + 1); }, save, submit };
}

export const REVIEW_CHANGED = 'apraizal:review-changed';

/** Whether the self-review is waiting for the person: 'open' (goals to review, not sent yet), 'sent', or 'none'. */
export function useReviewStatus(orgId: string | undefined): 'open' | 'sent' | 'none' {
  const [status, setStatus] = useState<'open' | 'sent' | 'none'>('none');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(REVIEW_CHANGED, bump);
    return () => window.removeEventListener(REVIEW_CHANGED, bump);
  }, []);
  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get(`/orgs/${orgId}/my-goals`, { params: { cycles: 'all' } });
        const cycle = cyclesOf(Array.isArray(res.data) ? res.data : []).current;
        if (!cycle || !/^\d{4}$/.test(cycle)) {
          if (!cancelled) setStatus('none');
          return;
        }
        const review = await api.get(`/orgs/${orgId}/self-review`, { params: { cycle } });
        if (cancelled) return;
        const info: ReviewInfo = review.data;
        if (info.review?.status === 'SUBMITTED') setStatus('sent');
        else setStatus(info.goalIds.length ? 'open' : 'none');
      } catch {
        if (!cancelled) setStatus('none');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId, tick]);
  return status;
}
