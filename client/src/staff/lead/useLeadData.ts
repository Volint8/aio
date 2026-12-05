import { useMemo } from 'react';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { fetchOkrBoard, fetchReviewStatus, fetchSubmittedReviews, useLoad, type OkrBoard, type ReviewState } from './leadApi';
import { cycleOf, lookedAfter, peopleOf } from './leadModel';

const EMPTY_BOARD: OkrBoard = { cycle: null, objectives: [] };

/** What the lead and admin screens share: the people, whom you look after, the cycle, OKRs and self-review states. */
export function useLeadData() {
  const { user } = useAuth();
  const { org, role, allTasks, today } = useStaff();
  const me = user?.id || '';
  const people = useMemo(() => peopleOf(org), [org]);
  const mine = useMemo(() => lookedAfter(people, me, role), [people, me, role]);
  const cycle = useMemo(() => cycleOf(org, today), [org, today]);
  const board = useLoad(fetchOkrBoard, org?.id, EMPTY_BOARD);
  const reviews = useLoad<ReviewState[]>((id) => fetchReviewStatus(id, cycle.reviewYear), org?.id, [], cycle.reviewYear);
  const krs = useMemo(() => board.data.objectives.flatMap((o) => o.keyResults), [board.data]);
  return { me, role, org, people, mine, cycle, board, krs, reviews, tasks: allTasks, today };
}

export type SubmittedReview = {
  id: string;
  cycle: string;
  ratings: Array<{ goalId: string; goalTitle?: string; rating: string | null; achieved?: string; blockers?: string }>;
  reflection?: { proudOf?: string; differently?: string; support?: string };
  user?: { id: string; name: string | null; email: string };
};

/** The self-reviews people have sent, to read them and quote them in appraisals. */
export function useSubmittedReviews(year: string) {
  const { org } = useStaff();
  return useLoad<SubmittedReview[]>((id) => fetchSubmittedReviews(id, year), org?.id, [], year);
}

export const reviewOf = (reviews: SubmittedReview[], personId: string) => reviews.find((r) => r.user?.id === personId);

/** The words a person wrote in their self-review, for the appraisal draft. */
export const selfReviewText = (review: SubmittedReview | undefined) =>
  (review?.ratings || []).map((r) => r.achieved?.trim()).find(Boolean) || review?.reflection?.proudOf?.trim() || '';
