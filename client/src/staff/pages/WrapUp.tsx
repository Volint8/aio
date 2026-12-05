import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { compareTasks, dueDayOf, stageOf, stateOf, type ServerTask } from '../taskModel';
import { errorText, setTaskDue, setTaskStatus, submitTask } from '../taskApi';
import { useMyGoals } from '../useMyGoals';
import { dateLabel, dayLabel, nextWeekDay } from '../week';
import { firstNameOf } from '../format';
import TaskCard from '../components/TaskCard';
import QuickAdd from '../components/QuickAdd';

type Outcome = { kind: 'done' | 'going' | 'moved'; previousDue?: string | null; previousStatus?: string; movedTo?: string };

const OUTCOME_TEXT = {
  done: 'Sent for review',
  going: 'Still going',
  moved: 'Moved',
} as const;

/** Friday's prompt lands here: one tap per task to say how the week went, and a place to log work that wasn't listed. */
export default function WrapUp() {
  const { user } = useAuth();
  const { org, tasks, tasksLoaded, today, refreshTasks } = useStaff();
  const userId = user?.id || '';
  const { keyResults } = useMyGoals(org?.id, userId, today);
  const [order, setOrder] = useState<string[] | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [busyId, setBusyId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logged, setLogged] = useState<ServerTask[]>([]);

  // Fix the list when it first loads, so tasks stay on screen (with what happened) after they are marked.
  useEffect(() => {
    if (!tasksLoaded || order) return;
    setOrder(tasks.filter((t) => stageOf(stateOf(t)) === 'active').sort(compareTasks).map((t) => t.id));
  }, [tasksLoaded, tasks, order]);

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const rows = (order || []).map((id) => byId.get(id)).filter((t): t is ServerTask => Boolean(t));
  const marked = rows.filter((t) => outcomes[t.id]).length;

  const run = async (task: ServerTask, action: () => Promise<Outcome | null>) => {
    setBusyId(task.id);
    setErrors((e) => ({ ...e, [task.id]: '' }));
    try {
      const outcome = await action();
      setOutcomes((o) => {
        const next = { ...o };
        if (outcome) next[task.id] = outcome;
        else delete next[task.id];
        return next;
      });
      await refreshTasks();
    } catch (err) {
      setErrors((e) => ({ ...e, [task.id]: errorText(err) }));
    } finally {
      setBusyId('');
    }
  };

  const markDone = (task: ServerTask) =>
    run(task, async () => {
      await submitTask(task.id);
      return { kind: 'done', previousStatus: task.status };
    });

  const markGoing = (task: ServerTask) =>
    run(task, async () => {
      if (stateOf(task) === 'todo') await setTaskStatus(task.id, 'IN_PROGRESS');
      return { kind: 'going', previousStatus: task.status };
    });

  const moveNextWeek = (task: ServerTask) =>
    run(task, async () => {
      const previousDue = dueDayOf(task);
      const movedTo = nextWeekDay(previousDue, today);
      await setTaskDue(task.id, movedTo);
      return { kind: 'moved', previousDue, movedTo };
    });

  const undo = (task: ServerTask) =>
    run(task, async () => {
      const outcome = outcomes[task.id];
      if (!outcome) return null;
      if (outcome.kind === 'done') await setTaskStatus(task.id, 'IN_PROGRESS');
      if (outcome.kind === 'going' && outcome.previousStatus && ['CREATED', 'TODO'].includes(outcome.previousStatus)) {
        await setTaskStatus(task.id, 'CREATED');
      }
      if (outcome.kind === 'moved') await setTaskDue(task.id, outcome.previousDue ?? null);
      return null;
    });

  const name = firstNameOf(user?.name, user?.email);

  return (
    <div className="sa-page sa-narrow">
      <header className="sa-page-head">
        <p className="sa-eyebrow">{dayLabel(today)}</p>
        <h1>Mark your tasks{name ? `, ${name}` : ''}</h1>
        <p className="sa-lede">One tap each: is it done, still going, or for next week? Done work goes to your reviewer.</p>
      </header>

      {!tasksLoaded || !order ? (
        <p className="sa-loading" role="status">Loading your tasks…</p>
      ) : (
        <>
          <section className="sa-group" aria-labelledby="wrap-open">
            <div className="sa-group-head">
              <h2 id="wrap-open" className="sa-group-title">Open this week · {rows.length}</h2>
              {rows.length > 0 && <span className="sa-progress sa-mono" aria-live="polite">{marked} of {rows.length} marked</span>}
            </div>
            {rows.length === 0 ? (
              <p className="sa-empty-line">Nothing open. Log anything you did below.</p>
            ) : (
              <div className="sa-stack">
                {rows.map((task) => {
                  const outcome = outcomes[task.id];
                  const busy = busyId === task.id;
                  const canMove = task.assigneeId === userId;
                  return (
                    <TaskCard
                      key={task.id}
                      task={task}
                      today={today}
                      userId={userId}
                      status={
                        <>
                          {errors[task.id] && <p className="sa-form-error" role="alert">{errors[task.id]}</p>}
                          {outcome && (
                            <p className={`sa-outcome is-${outcome.kind}`}>
                              {outcome.kind === 'moved' && outcome.movedTo ? `Moved to ${dayLabel(outcome.movedTo)}` : OUTCOME_TEXT[outcome.kind]}
                              <button type="button" className="sa-linkbtn" onClick={() => undo(task)} disabled={busy}>Undo</button>
                            </p>
                          )}
                        </>
                      }
                      actions={!outcome && (
                        <>
                          <button type="button" className="sa-btn is-small is-dark" disabled={busy} onClick={() => markDone(task)}>Done</button>
                          <button type="button" className="sa-btn is-small" disabled={busy} onClick={() => markGoing(task)}>Still going</button>
                          {canMove && (
                            <button type="button" className="sa-btn is-small" disabled={busy} onClick={() => moveNextWeek(task)}>Next week</button>
                          )}
                        </>
                      )}
                    />
                  );
                })}
              </div>
            )}
          </section>

          <section className="sa-group" aria-labelledby="wrap-log">
            <h2 id="wrap-log" className="sa-group-title">Did something that isn't listed?</h2>
            <p className="sa-help">Log it with the day you did it. It's marked as logged after the fact and goes to your reviewer.</p>
            {org && userId && (
              <div className="sa-card sa-pad">
                <QuickAdd
                  mode="done"
                  organizationId={org.id}
                  userId={userId}
                  today={today}
                  keyResults={keyResults}
                  onCreated={(task) => {
                    setLogged((l) => [task, ...l]);
                    void refreshTasks();
                  }}
                />
              </div>
            )}
            {logged.length > 0 && (
              <ul className="sa-logged">
                {logged.map((task) => (
                  <li key={task.id}>
                    <Link to={`/tasks/${task.id}`}>{task.title}</Link>
                    <span className="sa-mono">Done {task.completedAt ? dateLabel(task.completedAt.slice(0, 10)) : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="sa-page-foot">
            <Link to="/tasks" className="sa-btn is-primary">{rows.length > 0 && marked === rows.length ? 'All marked · Finish' : 'Finish'}</Link>
          </div>
        </>
      )}
    </div>
  );
}
