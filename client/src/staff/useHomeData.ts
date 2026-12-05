import { useEffect, useState } from 'react';
import api from '../services/api';

export type GoalSummary = {
  id: string;
  title: string;
  scope: string;
  progressPct: number;
  taskCount: number;
  verifiedCount: number;
  evidenceCount: number;
  keyResults: Array<{ id: string; title: string; progressPct: number; taskCount: number; verifiedCount: number; actualValue: number; targetValue: number | null; metricUnit: string | null }>;
};

export type Quote = { id: string; text: string; author: string | null };

type Loadable<T> = { data: T; loaded: boolean; failed: boolean };

/** The person's goals with progress, from /orgs/:id/my-goals. */
export function useGoalSummaries(orgId: string | undefined, refreshKey = 0): Loadable<GoalSummary[]> {
  const [state, setState] = useState<Loadable<GoalSummary[]>>({ data: [], loaded: false, failed: false });
  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    api.get(`/orgs/${orgId}/my-goals`)
      .then((res) => !cancelled && setState({ data: Array.isArray(res.data) ? res.data : [], loaded: true, failed: false }))
      .catch((err) => {
        console.error('Failed to load goals', err);
        if (!cancelled) setState((s) => ({ ...s, loaded: true, failed: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, refreshKey]);
  return state;
}

/** The organisation's quotes, newest first; the dashboard shows the newest as the thought for the week. */
export function useQuotes(orgId: string | undefined): Quote[] {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    api.get(`/orgs/${orgId}/quotes`)
      .then((res) => !cancelled && setQuotes(Array.isArray(res.data) ? res.data.filter((q: Quote) => q?.text) : []))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [orgId]);
  return quotes;
}
