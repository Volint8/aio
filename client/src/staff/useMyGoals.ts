import { useEffect, useState } from 'react';
import api from '../services/api';

export type MyKeyResult = {
  id: string;
  title: string;
  goal: string;
  /** YYYY-MM-DD */
  start: string | null;
  end: string | null;
};

type ApiOkr = {
  title: string;
  status?: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  keyResults?: Array<{ id: string; title: string; assignedUserId?: string | null; ownerIds?: string[] | null }>;
};

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);

/** The key results this person owns in open goals, for linking new tasks. */
export function pickMyKeyResults(okrs: ApiOkr[], userId: string, today: string): MyKeyResult[] {
  const out: MyKeyResult[] = [];
  for (const okr of okrs) {
    if ((okr.status || 'OPEN').toUpperCase() !== 'OPEN') continue;
    const end = day(okr.periodEnd);
    if (end && end < today) continue;
    for (const kr of okr.keyResults || []) {
      const mine = kr.assignedUserId === userId || (kr.ownerIds || []).includes(userId);
      if (mine) out.push({ id: kr.id, title: kr.title, goal: okr.title, start: day(okr.periodStart), end });
    }
  }
  return out;
}

/** Why a day can't be used with a key result, or null when it can. */
export function outsideGoalPeriod(kr: MyKeyResult | undefined, dueDay: string | null): string | null {
  if (!kr || !dueDay) return null;
  if (kr.start && dueDay < kr.start) return `“${kr.goal}” starts later than that day.`;
  if (kr.end && dueDay > kr.end) return `“${kr.goal}” ends before that day.`;
  return null;
}

export function useMyGoals(orgId: string | undefined, userId: string | undefined, today: string) {
  const [keyResults, setKeyResults] = useState<MyKeyResult[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!orgId || !userId) return;
    let cancelled = false;
    api.get(`/orgs/${orgId}/okrs`)
      .then((res) => {
        if (!cancelled) setKeyResults(pickMyKeyResults(Array.isArray(res.data) ? res.data : [], userId, today));
      })
      .catch((err) => console.error('Failed to load goals', err))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [orgId, userId, today]);
  return { keyResults, loaded };
}
