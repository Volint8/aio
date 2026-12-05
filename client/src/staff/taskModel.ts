/**
 * How the staff app reads a task. The server keeps two fields (status and approvalStatus);
 * the design shows one state per task, and groups tasks by when they are due.
 */

export type ServerTask = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  approvalStatus?: string | null;
  approvalNotes?: string | null;
  priority?: string | null;
  dueDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string | null;
  approvedById?: string | null;
  completedAt?: string | null;
  loggedAfterFact?: boolean;
  createdByUserId?: string | null;
  assigneeId?: string | null;
  supporterId?: string | null;
  assignee?: { id: string; name: string | null; email: string } | null;
  supporter?: { id: string; name: string | null; email: string } | null;
  createdBy?: { id: string; name: string | null; email: string } | null;
  attachments?: Array<{
    id: string; type?: string | null; fileName?: string | null; filePath?: string | null; url?: string | null; createdAt?: string;
  }>;
  comments?: Array<{ id: string; content: string; createdAt: string; user?: { id: string; name: string | null; email: string } | null }>;
  krImpacts?: Array<{
    okrKeyResultId?: string;
    actualValue?: number | null;
    okrKeyResult?: { id: string; title: string; okr?: { id: string; title: string } | null } | null;
  }>;
};

/** The staff app shows only work the person does or supports. The API also returns their teammates' tasks. */
export const isMine = (task: Pick<ServerTask, 'assigneeId' | 'supporterId' | 'assignee' | 'supporter'>, userId: string | null | undefined) =>
  Boolean(userId) && (
    task.assigneeId === userId || task.supporterId === userId || task.assignee?.id === userId || task.supporter?.id === userId
  );

export type TaskState = 'todo' | 'progress' | 'returned' | 'hold' | 'submitted' | 'verified' | 'cancelled';
export type Stage = 'active' | 'submitted' | 'verified';

export function stateOf(task: Pick<ServerTask, 'status' | 'approvalStatus'>): TaskState {
  const status = (task.status || '').toUpperCase();
  const approval = (task.approvalStatus || '').toUpperCase();
  if (status === 'CANCELLED') return 'cancelled';
  if (approval === 'APPROVED') return 'verified';
  if (status === 'IN_REVIEW' || status === 'COMPLETED' || status === 'DONE') return 'submitted';
  if (approval === 'REJECTED') return 'returned';
  if (status === 'ON_HOLD') return 'hold';
  if (status === 'IN_PROGRESS') return 'progress';
  return 'todo';
}

export function stageOf(state: TaskState): Stage | null {
  if (state === 'submitted') return 'submitted';
  if (state === 'verified') return 'verified';
  if (state === 'cancelled') return null;
  return 'active';
}

/** Open work: the person still has something to do on it. */
export const isOpen = (state: TaskState) => state === 'todo' || state === 'progress' || state === 'returned';

/** A calendar day as YYYY-MM-DD in the browser's time zone. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The due day of a task. Due dates are stored as midnight UTC of the chosen day. */
export function dueDayOf(task: Pick<ServerTask, 'dueDate'>): string | null {
  if (!task.dueDate) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(task.dueDate);
  return match ? match[1] : null;
}

function daysBetween(fromDay: string, toDay: string): number {
  const from = Date.UTC(+fromDay.slice(0, 4), +fromDay.slice(5, 7) - 1, +fromDay.slice(8, 10));
  const to = Date.UTC(+toDay.slice(0, 4), +toDay.slice(5, 7) - 1, +toDay.slice(8, 10));
  return Math.round((to - from) / 86400000);
}

/** Days past due (positive) for open work, otherwise 0. */
export function daysOverdue(task: ServerTask, today: string): number {
  const due = dueDayOf(task);
  if (!due || !isOpen(stateOf(task))) return 0;
  return Math.max(0, daysBetween(due, today));
}

const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Soonest due first, then higher priority, then title. Tasks with no due date go last. */
export function compareTasks(a: ServerTask, b: ServerTask): number {
  const da = dueDayOf(a) ?? '9999-12-31';
  const db = dueDayOf(b) ?? '9999-12-31';
  if (da !== db) return da < db ? -1 : 1;
  const pa = PRIORITY_RANK[(a.priority || 'LOW').toUpperCase()] ?? 2;
  const pb = PRIORITY_RANK[(b.priority || 'LOW').toUpperCase()] ?? 2;
  if (pa !== pb) return pa - pb;
  return a.title.localeCompare(b.title);
}
