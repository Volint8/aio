import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { daysOverdue, dueText, goalOf, STATE_LABEL, stateOf, type ServerTask } from '../taskModel';
import { firstNameOf } from '../format';

type Props = {
  task: ServerTask;
  today: string;
  userId?: string;
  /** Buttons under the card, e.g. the wrap-up choices. */
  actions?: ReactNode;
  /** A line under the meta, e.g. what just happened to the task. */
  status?: ReactNode;
};

/** One task as the design draws it: title and state, then goal and due day. The title opens the task. */
export default function TaskCard({ task, today, userId, actions, status }: Props) {
  const location = useLocation();
  const state = stateOf(task);
  const overdue = daysOverdue(task, today) > 0;
  const supporting = userId && task.supporterId === userId && task.assigneeId !== userId;
  const context = supporting
    ? `Supporting ${firstNameOf(task.assignee?.name || task.assignee?.email || '') || 'a teammate'}`
    : goalOf(task);
  const high = (task.priority || '').toUpperCase() === 'HIGH';

  return (
    <article className="sa-task">
      <div className="sa-task-top">
        <Link to={`/tasks/${task.id}`} state={{ from: location.pathname }} className="sa-task-title">{task.title}</Link>
        <span className={`sa-pill is-${state}`}>{STATE_LABEL[state]}</span>
      </div>
      <p className="sa-task-meta">
        {context && <>{context} · </>}
        <span className={overdue ? 'is-overdue' : 'sa-mono'}>{dueText(task, today)}</span>
        {high && !overdue && <span className="is-high"> · ● High</span>}
      </p>
      {state === 'returned' && task.approvalNotes && <p className="sa-task-note">“{task.approvalNotes}”</p>}
      {status}
      {actions && <div className="sa-task-actions">{actions}</div>}
    </article>
  );
}
