import { dueDayOf, stateOf, type ServerTask, type TaskState } from './taskModel';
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
  | 'cancel'
  | 'delete';

const LABEL: Record<QuickAction, string> = {
  start: 'Start task',
  submit: 'Submit for review',
  withdraw: 'Withdraw submission',
  resume: 'Resume',
  'not-started': 'Move back to To do',
  'next-week': 'Move to next week',
  hold: 'Put on hold',
  edit: 'Edit',
  duplicate: 'Duplicate',
  cancel: 'Cancel task',
  delete: 'Delete',
};

/** The menu wording, as the design has it: returned work is resubmitted. */
export const actionLabel = (action: QuickAction, state: TaskState) =>
  action === 'submit' && state === 'returned' ? 'Resubmit for review' : LABEL[action];

/** Open work can be moved to next week only if it isn't already due after this week. */
const canMoveToNextWeek = (task: ServerTask, today: string) => {
  const due = dueDayOf(task);
  return !due || due < addDays(mondayOf(today), 7);
};

export function quickActions(task: ServerTask, userId: string | null | undefined, today: string): QuickAction[] {
  const state = stateOf(task);
  const isAssignee = Boolean(userId) && task.assigneeId === userId;
  const createdByMe = Boolean(userId) && (task.createdByUserId === userId || task.createdBy?.id === userId);
  // Only the owner changes the status; a supporter comments from the task page.
  const involved = isAssignee;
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

export type PageAction = { action: QuickAction; label: string; hint: string; tone: 'primary' | 'secondary' };

/** The buttons beside a task on its page, with the line under each, as the design shows them. */
export function pageActions(task: ServerTask, userId: string | null | undefined, reviewer: string): PageAction[] {
  // Only the owner changes a task's status; supporters comment.
  if (!userId || task.assigneeId !== userId) return [];
  const edit: PageAction = { action: 'edit', label: 'Edit task', hint: 'Change the title, description, dates or OKR link.', tone: 'secondary' };
  const cap = reviewer.charAt(0).toUpperCase() + reviewer.slice(1);
  switch (stateOf(task)) {
    case 'todo':
      return [{ action: 'start', label: 'Start task', hint: 'Moves it to In Progress.', tone: 'primary' }, edit];
    case 'progress':
      return [
        { action: 'submit', label: 'Submit for review', hint: `${cap} will be asked to verify it. It’s locked while they review it.`, tone: 'primary' },
        edit,
        { action: 'hold', label: 'Put on hold', hint: 'Pauses the task. Whoever verifies your work can see it’s on hold.', tone: 'secondary' },
      ];
    case 'returned':
      return [{ action: 'submit', label: 'Resubmit for review', hint: 'Make the requested changes first.', tone: 'primary' }, edit];
    case 'submitted':
      return [{ action: 'withdraw', label: 'Withdraw submission', hint: `Locked while ${reviewer} reviews it. Withdraw it if you need to make changes.`, tone: 'secondary' }];
    case 'verified':
      return [{ action: 'duplicate', label: 'Duplicate task', hint: 'Verified. It counts towards your OKR and your appraisal, and can’t be changed.', tone: 'secondary' }];
    case 'hold':
      return [
        { action: 'resume', label: 'Resume task', hint: 'Moves it back to In Progress.', tone: 'primary' },
        { action: 'cancel', label: 'Cancel task', hint: 'Cancelled tasks stay in your history.', tone: 'secondary' },
      ];
    default:
      return [{ action: 'duplicate', label: 'Duplicate task', hint: 'This task was cancelled.', tone: 'secondary' }];
  }
}
