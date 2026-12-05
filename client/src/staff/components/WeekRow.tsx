import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { stateOf, type ServerTask } from '../taskModel';
import { isOverdue, PILL_LABEL, timelineText } from '../tracker';

/** A task line on the plan-your-week and wrap-up screens: title, status, when, and the buttons for that screen. */
export default function WeekRow({ task, today, children, note }: { task: ServerTask; today: string; children?: ReactNode; note?: ReactNode }) {
  const state = stateOf(task);
  const kr = task.krImpacts?.find((i) => i.okrKeyResult)?.okrKeyResult?.title;
  return (
    <div className="sa-week-row">
      <div className="sa-week-main">
        <Link to={`/tasks/${task.id}`}>{task.title}</Link>
        <p className="sa-hint">
          <span className={`sa-pill-text is-${state}`}>{PILL_LABEL[state]}</span>
          {' · '}
          <span className={isOverdue(task, today) ? 'sa-cell-due is-late' : ''}>{timelineText(task, today)}</span>
          {kr ? ` · ${kr}` : ''}
        </p>
        {note}
      </div>
      {children && <div className="sa-week-actions">{children}</div>}
    </div>
  );
}
