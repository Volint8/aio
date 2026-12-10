import { daysOverdue, dueDayOf, isOpen, stateOf, type ServerTask, type TaskState } from './taskModel';
import { dateLabel } from './week';

/** The status pill's words, as the design prints them. */
export const PILL_LABEL: Record<TaskState, string> = {
  todo: 'TO DO',
  progress: 'IN PROGRESS',
  returned: 'RETURNED',
  hold: 'ON HOLD',
  submitted: 'IN REVIEW',
  verified: 'VERIFIED',
  cancelled: 'CANCELLED',
};

export const isOverdue = (task: ServerTask, today: string) => daysOverdue(task, today) > 0;
export const isMineToOwn = (task: ServerTask, userId: string) => Boolean(userId) && task.assigneeId === userId;
export const isSupportingOnly = (task: ServerTask, userId: string) =>
  Boolean(userId) && task.supporterId === userId && task.assigneeId !== userId;

/** The day the work was finished: logged, submitted or verified tasks have one. */
export function doneDayOf(task: ServerTask): string | null {
  const state = stateOf(task);
  if (state !== 'submitted' && state !== 'verified') return null;
  const at = task.completedAt || task.approvedAt || task.updatedAt;
  return at ? at.slice(0, 10) : null;
}

/** The TIMELINE column: "Done 2 Dec", "Today", "8 Dec", or a dash. */
export function timelineText(task: ServerTask, today: string): string {
  const done = doneDayOf(task);
  if (done) return `Done ${dateLabel(done)}`;
  const due = dueDayOf(task);
  if (!due) return '—';
  return due === today ? 'Today' : dateLabel(due);
}

export type TabKey = 'all' | 'mine' | 'supporting' | 'todo' | 'progress' | 'review' | 'verified' | 'overdue';

export const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'all', label: 'All Tasks', hint: 'Everything you can see here.' },
  { key: 'mine', label: 'My Tasks', hint: 'Tasks where you are the primary assignee.' },
  { key: 'supporting', label: 'Supporting', hint: 'Tasks a teammate owns that you are helping with. Only the owner can change their status.' },
  { key: 'todo', label: 'To Do', hint: 'Planned work that hasn’t started yet.' },
  { key: 'progress', label: 'In Progress', hint: 'Work under way, including tasks returned with comments.' },
  { key: 'review', label: 'In Review', hint: 'Finished and waiting to be verified. Locked until verified or returned.' },
  { key: 'verified', label: 'Verified', hint: 'Verified work counts towards OKRs and appraisals.' },
  { key: 'overdue', label: 'Overdue', hint: 'Open tasks past their due date.' },
];

export const parseTab = (value: string | null): TabKey => (TABS.some((t) => t.key === value) ? (value as TabKey) : 'all');

export function inTab(task: ServerTask, tab: TabKey, userId: string, today: string): boolean {
  const state = stateOf(task);
  switch (tab) {
    case 'mine': return isMineToOwn(task, userId);
    case 'supporting': return isSupportingOnly(task, userId);
    case 'todo': return state === 'todo';
    case 'progress': return state === 'progress' || state === 'returned';
    case 'review': return state === 'submitted';
    case 'verified': return state === 'verified';
    case 'overdue': return isOverdue(task, today);
    default: return true;
  }
}

export type Priority = 'High' | 'Medium' | 'Low';
export const priorityOf = (task: ServerTask): Priority => {
  const p = (task.priority || 'LOW').toUpperCase();
  return p === 'HIGH' ? 'High' : p === 'MEDIUM' ? 'Medium' : 'Low';
};
export const PRIORITY_COLOR: Record<Priority, string> = { High: 'var(--amber-ink)', Medium: 'var(--amber)', Low: 'var(--field)' };

/** Matches the title (and the owner's name), case ignored. */
export const matchesQuery = (task: ServerTask, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return task.title.toLowerCase().includes(q) || (task.assignee?.name || '').toLowerCase().includes(q);
};

export type Stat = { key: string; label: string; value: number; hint: string; tab: TabKey; alert?: boolean; tone?: 'wait' | 'ok' };

/** The four cards on the dashboard and above the tracker, counted over the person's own tasks. */
export function focusStats(own: ServerTask[], today: string, reviewer: string): Stat[] {
  const open = own.filter((t) => isOpen(stateOf(t))).length;
  const review = own.filter((t) => stateOf(t) === 'submitted').length;
  const verified = own.filter((t) => stateOf(t) === 'verified').length;
  const overdue = own.filter((t) => isOverdue(t, today)).length;
  return [
    { key: 'open', label: 'OPEN', value: open, hint: 'To do, in progress or returned', tab: 'mine' },
    { key: 'review', label: 'AWAITING VERIFICATION', value: review, hint: `With ${reviewer}`, tab: 'review', tone: 'wait' },
    { key: 'verified', label: 'VERIFIED', value: verified, hint: 'Counts towards OKRs and appraisals', tab: 'verified', tone: 'ok' },
    { key: 'overdue', label: 'OVERDUE', value: overdue, hint: overdue ? 'Past the due date' : 'Nothing overdue', tab: 'overdue', alert: overdue > 0 },
  ];
}

/** Open tasks due today or later, soonest first; tasks with no due date last. Overdue work has its own card. */
export function comingUp(own: ServerTask[], today: string, limit = 5): ServerTask[] {
  return own
    .filter((t) => isOpen(stateOf(t)) && !isOverdue(t, today))
    .sort((a, b) => ((dueDayOf(a) || '9') < (dueDayOf(b) || '9') ? -1 : (dueDayOf(a) || '9') > (dueDayOf(b) || '9') ? 1 : 0))
    .slice(0, limit);
}

/** The line at the bottom of the ··· menu. */
export function menuHint(task: ServerTask, userId: string, reviewer: string): string {
  if (!isMineToOwn(task, userId)) {
    return `You are supporting ${task.assignee?.name || task.assignee?.email || 'a teammate'}. Add comments from the task page.`;
  }
  switch (stateOf(task)) {
    case 'todo': return 'Starting a task moves it to In Progress.';
    case 'progress': return `Submitting sends it to ${reviewer} to verify.`;
    case 'returned': return 'Make the requested changes, then resubmit.';
    case 'submitted': return `Locked while ${reviewer} reviews it. Withdraw it to make changes.`;
    case 'verified': return 'Verified tasks are locked. They count towards your OKRs.';
    case 'hold': return 'Paused tasks don’t move your OKRs.';
    default: return 'Cancelled tasks stay in your history.';
  }
}
