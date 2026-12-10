import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';

/** Calls the team lead and admin screens make. Errors are thrown; screens show errorText(err). */

export type BoardComment = { id: string; text: string; createdAt: string; user: { id: string; name: string | null; email: string } | null };
export type BoardKeyResult = {
  id: string;
  okrId: string;
  title: string;
  objective: string;
  baseline: string | null;
  assignee: { id: string; name: string | null; email: string } | null;
  /** The latest progress check-in by their lead or an admin; null until there is one. */
  checkInPct?: number | null;
  checkInAt?: string | null;
  teamNames: string[];
  progressPct: number;
  taskCount: number;
  verifiedCount: number;
  createdById: string | null;
  comments: BoardComment[];
};
export type BoardObjective = {
  id: string;
  title: string;
  description: string | null;
  periodStart: string;
  periodEnd: string;
  isOrgObjective: boolean;
  creator: { id: string; name: string | null; email: string } | null;
  progressPct: number;
  keyResults: BoardKeyResult[];
};
export type OkrBoard = {
  cycle: { cycleStart: string | null; cycleEnd: string | null; reviewDue: string | null } | null;
  objectives: BoardObjective[];
};

export type TeamPerson = { id: string; name: string | null; email: string };
export type Team = {
  id: string;
  name: string;
  leadUserId: string | null;
  leadUser: TeamPerson | null;
  members: Array<{ organizationMember: { userId: string; role: string; user: TeamPerson } }>;
};

export type ReviewState = { userId: string; status: 'DRAFT' | 'SUBMITTED'; submittedAt: string | null };
export type SignedAppraisal = {
  id: string;
  subjectType: 'INDIVIDUAL' | 'TEAM';
  subjectUserId: string | null;
  subjectTeamId: string | null;
  subjectName: string | null;
  cycle: string;
  summary: string;
  okrImpactScore: number | null;
  scoreBreakdown: { metrics?: Array<{ label: string; value: string }>; verifiedTasks?: number } | null;
  createdAt: string;
  createdByUser: { name: string | null; email: string } | null;
};

export const fetchOkrBoard = (orgId: string) => api.get<OkrBoard>(`/orgs/${orgId}/okr-board`).then((r) => r.data);
type RawTeamMember = {
  userId?: string | null; id?: string | null; name?: string | null; email?: string | null; role?: string | null;
  organizationMember?: { userId: string; role: string; user: TeamPerson } | null;
};
type RawTeam = Omit<Team, 'leadUserId' | 'members'> & { leadUserId?: string | null; members?: RawTeamMember[] | null };

/**
 * GET /orgs/:id/teams sends each member flat ({ userId, name, email, role }) and the lead only as leadUser.
 * This gives the screens one shape, so a team with members can't break them.
 */
export function teamFromApi(raw: RawTeam): Team {
  const members = (raw.members || []).flatMap((m) => {
    if (m.organizationMember?.userId) return [{ organizationMember: m.organizationMember }];
    const userId = m.userId || m.id;
    if (!userId) return [];
    return [{ organizationMember: { userId, role: m.role || 'MEMBER', user: { id: userId, name: m.name ?? null, email: m.email || '' } } }];
  });
  return { ...raw, leadUserId: raw.leadUserId ?? raw.leadUser?.id ?? null, leadUser: raw.leadUser ?? null, members };
}

export const fetchTeams = (orgId: string) =>
  api.get<RawTeam[]>(`/orgs/${orgId}/teams`).then((r) => (Array.isArray(r.data) ? r.data.map(teamFromApi) : []));
export const fetchReviewStatus = (orgId: string, cycle: string) =>
  api.get<ReviewState[]>(`/orgs/${orgId}/review-status`, { params: { cycle } }).then((r) => (Array.isArray(r.data) ? r.data : []));
export const fetchSignedAppraisals = (orgId: string) =>
  api.get<SignedAppraisal[]>(`/orgs/${orgId}/appraisals/signed`).then((r) => (Array.isArray(r.data) ? r.data : []));
export const fetchSubmittedReviews = (orgId: string, cycle: string) =>
  api.get(`/orgs/${orgId}/self-reviews`, { params: { cycle } }).then((r) => (Array.isArray(r.data) ? r.data : []));

/** Verify finished work, with an optional note, or return it with the changes needed. */
export const verifyTask = (taskId: string, note: string) => api.put(`/tasks/${taskId}`, { approvalAction: 'APPROVE', approvalNotes: note.trim() || undefined });
export const returnTask = (taskId: string, note: string) => api.put(`/tasks/${taskId}`, { approvalAction: 'REJECT', approvalNotes: note.trim() });

export type AlertTarget = { type: 'INDIVIDUAL' | 'TEAM'; id: string };
export const sendAlert = (orgId: string, target: AlertTarget, message: string, link?: string) =>
  api.post('/notifications/send-alert', { organizationId: orgId, targetType: target.type, targetId: target.id, type: 'PRIORITY_ALERT', message: message.trim(), link });

export const createKeyResult = (orgId: string, input: { okrId: string | null; objective: string; title: string; baseline: string; assignedUserId: string }) =>
  api.post(`/orgs/${orgId}/key-results`, input);
export const checkInKeyResult = (orgId: string, keyResultId: string, progressPct: number) =>
  api.put(`/orgs/${orgId}/key-results/${keyResultId}/check-in`, { progressPct });
export const commentOnKeyResult = (orgId: string, keyResultId: string, text: string) =>
  api.post(`/orgs/${orgId}/key-results/${keyResultId}/comments`, { text: text.trim() });
export const createObjective = (orgId: string, input: { title: string; description: string; periodStart: string; periodEnd: string }) =>
  api.post(`/orgs/${orgId}/okrs`, { ...input, status: 'OPEN', assignments: [], keyResults: [] });
export const saveCycle = (orgId: string, cycle: { cycleStart: string; cycleEnd: string; reviewDue: string | null }) =>
  api.put(`/orgs/${orgId}/cycle`, cycle);
export const signOffAppraisal = (orgId: string, input: {
  subjectType: 'INDIVIDUAL' | 'TEAM'; subjectId: string; cycle: string; summary: string;
  metrics: Array<{ label: string; value: string }>; verifiedTasks: number; okrProgress: number | null;
}) => api.post(`/orgs/${orgId}/appraisals/sign-off`, input);

export const createTeam = (orgId: string, input: { name: string; leadUserId?: string; memberUserIds: string[] }) => api.post(`/orgs/${orgId}/teams`, input);
export const updateTeam = (orgId: string, teamId: string, input: { name: string; leadUserId?: string; memberUserIds: string[] }) =>
  api.patch(`/orgs/${orgId}/teams/${teamId}`, input);
export const deleteTeam = (orgId: string, teamId: string) => api.delete(`/orgs/${orgId}/teams/${teamId}`);

export type Loadable<T> = { data: T; loaded: boolean; failed: boolean; reload: () => void };

/** Loads something once the organisation is known, and again on reload(). Keeps the old data while reloading. */
export function useLoad<T>(load: ((orgId: string) => Promise<T>) | null, orgId: string | undefined, empty: T, key = ''): Loadable<T> {
  const [state, setState] = useState<{ data: T; loaded: boolean; failed: boolean }>({ data: empty, loaded: false, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!orgId || !load) return;
    let cancelled = false;
    load(orgId)
      .then((data) => !cancelled && setState({ data, loaded: true, failed: false }))
      .catch((err) => {
        console.error('Failed to load', err);
        if (!cancelled) setState((s) => ({ ...s, loaded: true, failed: true }));
      });
    return () => {
      cancelled = true;
    };
    // `load` is a module-level function; `key` covers its arguments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, attempt, key]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}

/** The plan's seat count; the free plan (fewer than 10 staff) has 9. */
export const fetchSeatCap = (orgId: string) =>
  api.get('/subscriptions/current', { headers: { 'x-organization-id': orgId } }).then((r) => Number(r.data?.subscription?.userCount) || 9);
