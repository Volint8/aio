import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { compareTasks, dueDayOf, stageOf, stateOf, type ServerTask } from '../taskModel';
import { errorText, setTaskDue, setTaskStatus, submitTask } from '../taskApi';
import { addDays, dayLabel, mondayOf, nextWeekDay } from '../week';
import { firstNameOf } from '../format';
import { useTaskForm } from '../taskFormContext';
import WeekRow from '../components/WeekRow';

type Outcome = { kind: 'done' | 'going' | 'moved'; previousDue?: string | null; previousStatus?: string; movedTo?: string };

const OUTCOME_TEXT = {
  done: 'Sent for review',
  going: 'Still going',
  moved: 'Moved',
} as const;

/** Friday's prompt lands here: one tap per task to say how the week went, and a place to log work that wasn't listed. */
export default function WrapUp() {
  const { user } = useAuth();
  const { tasks, tasksLoaded, today, refreshTasks } = useStaff();
  const openForm = useTaskForm();
  const userId = user?.id || '';
  const [order, setOrder] = useState<string[] | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [busyId, setBusyId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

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

  const weekStart = mondayOf(today);
  // Same rule as the ··· menu: work already due after this week isn't moved again.
  const movable = (task: ServerTask) => { const due = dueDayOf(task); return !due || due < addDays(weekStart, 7); };
  const logged = tasks.filter((t) => t.assigneeId === userId && t.loggedAfterFact && (t.createdAt || '').slice(0, 10) >= weekStart);

  return (
    <>
      <div className="sa-head-row">
        <div>
          <p className="sa-eyebrow">{dayLabel(today).toUpperCase()}</p>
          <h1 className="sa-serif sa-page-title" style={{ marginTop: 4 }}>Mark your tasks{name ? `, ${name}` : ''}</h1>
          <p className="sa-hint" style={{ marginTop: 4 }}>One tap each: is it done, still going, or for next week? Done work goes to whoever verifies it.</p>
        </div>
        {rows.length > 0 && <span className="sa-mono" aria-live="polite" style={{ fontSize: 13, fontWeight: 600 }}>{marked} of {rows.length} marked</span>}
      </div>

      {!tasksLoaded || !order ? (
        <p className="sa-loading" role="status" style={{ marginTop: 18 }}>Loading your tasks…</p>
      ) : (
        <>
          <section className="sa-week-group" aria-labelledby="wrap-open">
            <h2 id="wrap-open" className="sa-serif">Open this week · {rows.length}</h2>
            <div className="sa-card">
              {rows.length === 0 ? (
                <p className="sa-hint" style={{ padding: '14px 20px' }}>Nothing open. Log anything you did below.</p>
              ) : rows.map((task) => {
                const outcome = outcomes[task.id];
                const busy = busyId === task.id;
                const note = (
                  <>
                    {errors[task.id] && <p className="sa-form-error" role="alert">{errors[task.id]}</p>}
                    {outcome && (
                      <p className="sa-outcome">
                        {outcome.kind === 'moved' && outcome.movedTo ? `Moved to ${dayLabel(outcome.movedTo)}` : OUTCOME_TEXT[outcome.kind]}
                        <button type="button" className="sa-link is-underline" onClick={() => undo(task)} disabled={busy}>Undo</button>
                      </p>
                    )}
                  </>
                );
                return (
                  <WeekRow key={task.id} task={task} today={today} note={note}>
                    {!outcome && (
                      <>
                        <button type="button" className="sa-btn is-xs is-dark" disabled={busy} onClick={() => markDone(task)}>Done</button>
                        <button type="button" className="sa-btn is-xs" disabled={busy} onClick={() => markGoing(task)}>Still going</button>
                        {task.assigneeId === userId && movable(task) && (
                          <button type="button" className="sa-btn is-xs" disabled={busy} onClick={() => moveNextWeek(task)}>Next week</button>
                        )}
                      </>
                    )}
                  </WeekRow>
                );
              })}
            </div>
          </section>

          <section className="sa-week-group" aria-labelledby="wrap-log">
            <h2 id="wrap-log" className="sa-serif">Did something that isn't listed?</h2>
            <div className="sa-card sa-pad">
              <p className="sa-hint" style={{ marginBottom: 12 }}>Log it with the day you did it. It's marked as logged after the fact and goes straight for verification.</p>
              <button type="button" className="sa-btn is-dark" onClick={() => openForm({ mode: 'create', status: 'done', date: today })}>+ Log work already done</button>
            </div>
            {logged.length > 0 && (
              <div className="sa-card" style={{ marginTop: 12 }}>
                {logged.map((task) => <WeekRow key={task.id} task={task} today={today} />)}
              </div>
            )}
          </section>

          <div className="sa-week-foot">
            <Link to="/tasks" className="sa-btn is-accent">{rows.length > 0 && marked === rows.length ? 'All marked · Finish' : 'Finish'}</Link>
          </div>
        </>
      )}
    </>
  );
}
