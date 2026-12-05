import { dueDayOf, goalOf, stageOf, stateOf, type ServerTask, type Stage, type TaskState } from './taskModel';
import { addDays, mondayOf } from './week';

/**
 * The ··· menu on a task. What it offers depends on the task's state and on the person's part in it:
 * only the assignee moves the due day, and only the person who created a task can delete it (as the API allows).
 */
export type QuickAction =
  | 'start'
  | 'submit'
  | 'withdraw'
  | 'resume'
  | 'not-started'
  | 'next-week'
  | 'hold'
  | 'edit'
  | 'duplicate'
  | 'delete';

export const ACTION_LABEL: Record<QuickAction, string> = {
  start: 'Start',
  submit: 'Submit for review',
  withdraw: 'Withdraw from review',
  resume: 'Resume',
  'not-started': 'Move back to To do',
  'next-week': 'Move to next week',
  hold: 'Put on hold',
  edit: 'Edit task',
  duplicate: 'Duplicate',
  delete: 'Delete',
};

/** Open work can be moved to next week only if it isn't already due after this week. */
const canMoveToNextWeek = (task: ServerTask, today: string) => {
  const due = dueDayOf(task);
  return !due || due < addDays(mondayOf(today), 7);
};

export function quickActions(task: ServerTask, userId: string | null | undefined, today: string): QuickAction[] {
  const state = stateOf(task);
  const isAssignee = Boolean(userId) && task.assigneeId === userId;
  const isHelper = Boolean(userId) && task.supporterId === userId;
  const createdByMe = Boolean(userId) && (task.createdByUserId === userId || task.createdBy?.id === userId);
  const involved = isAssignee || isHelper;
  const actions: QuickAction[] = [];
  const push = (...items: QuickAction[]) => actions.push(...items);

  if (involved) {
    if (state === 'todo') push('start', 'submit');
    if (state === 'progress') push('submit', 'not-started');
    if (state === 'returned') push('submit');
    if (state === 'hold') push('resume');
    if (state === 'submitted') push('withdraw');
    if ((state === 'todo' || state === 'progress' || state === 'returned') && isAssignee && canMoveToNextWeek(task, today)) push('next-week');
    if (state === 'todo' || state === 'progress' || state === 'returned') push('hold');
    if (state !== 'verified' && state !== 'cancelled' && state !== 'submitted') push('edit');
  }
  push('duplicate');
  // Submitted and verified work is part of someone's record, so it stays.
  if (createdByMe && (state === 'todo' || state === 'progress' || state === 'returned' || state === 'hold')) push('delete');
  return actions;
}

/** The one big button at the bottom of a task. */
export function primaryAction(task: ServerTask, userId: string | null | undefined): { action: QuickAction; label: string } | null {
  const involved = Boolean(userId) && (task.assigneeId === userId || task.supporterId === userId);
  if (!involved) return null;
  const state: TaskState = stateOf(task);
  if (state === 'todo') return { action: 'start', label: 'Start task' };
  if (state === 'progress') return { action: 'submit', label: 'Submit for review' };
  if (state === 'returned') return { action: 'submit', label: 'Submit again' };
  if (state === 'hold') return { action: 'resume', label: 'Resume' };
  return null;
}

export type TaskFilter = 'all' | 'mine' | 'supporting' | 'high';
export const FILTERS: TaskFilter[] = ['all', 'mine', 'supporting', 'high'];
export const FILTER_LABEL: Record<TaskFilter, string> = {
  all: 'All',
  mine: 'Mine',
  supporting: "I'm supporting",
  high: 'High priority',
};

export const isSupporting = (task: ServerTask, userId: string | null | undefined) =>
  Boolean(userId) && task.supporterId === userId && task.assigneeId !== userId;

export function matchesFilter(task: ServerTask, filter: TaskFilter, userId: string | null | undefined): boolean {
  if (filter === 'mine') return Boolean(userId) && task.assigneeId === userId;
  if (filter === 'supporting') return isSupporting(task, userId);
  if (filter === 'high') return (task.priority || '').toUpperCase() === 'HIGH';
  return true;
}

/** Every word typed must appear in the title, notes, goal or key result. */
export function matchesSearch(task: ServerTask, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const keyResults = (task.krImpacts || []).map((impact) => impact.okrKeyResult?.title || '').join(' ');
  const haystack = `${task.title} ${task.description || ''} ${goalOf(task) || ''} ${keyResults}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export const parseStage = (value: string | null): Stage | null =>
  value === 'active' || value === 'submitted' || value === 'verified' ? value : null;
export const parseFilter = (value: string | null): TaskFilter => (FILTERS as string[]).includes(value || '') ? (value as TaskFilter) : 'all';

export const inStage = (task: ServerTask, stage: Stage) => stageOf(stateOf(task)) === stage;

const dayOf = (value: string | null | undefined) => (value ? value.slice(0, 10) : '');

/** Submitted work, newest first. */
export const sortSubmitted = (tasks: ServerTask[]) =>
  [...tasks].sort((a, b) => (dayOf(b.completedAt || b.updatedAt) > dayOf(a.completedAt || a.updatedAt) ? 1 : -1) || a.title.localeCompare(b.title));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Verified work by the month it was verified, newest month first. */
export function groupVerified(tasks: ServerTask[]): Array<{ key: string; label: string; tasks: ServerTask[] }> {
  const groups = new Map<string, ServerTask[]>();
  for (const task of tasks) {
    const key = (task.approvedAt || task.updatedAt || '').slice(0, 7) || 'unknown';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(task);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, list]) => ({
      key,
      label: key === 'unknown' ? 'Earlier' : `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`,
      tasks: list.sort((a, b) => ((b.approvedAt || '') > (a.approvedAt || '') ? 1 : -1)),
    }));
}
