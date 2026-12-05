import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { compareTasks, dueDayOf, isOpen, stageOf, stateOf, type ServerTask } from '../taskModel';
import { errorText, setTaskDue } from '../taskApi';
import { dateLabel, dayName, defaultPlanDay, planWeekOf, weekEndOf } from '../week';
import { firstNameOf } from '../format';
import { useTaskForm } from '../taskFormContext';
import WeekRow from '../components/WeekRow';

/** Monday's prompt lands here: see what's carried over and due, then add the rest of the week in a few taps. */
export default function PlanWeek() {
  const { user } = useAuth();
  const { tasks, tasksLoaded, today, refreshTasks, toast } = useStaff();
  const openForm = useTaskForm();
  const userId = user?.id || '';
  const weekStart = planWeekOf(today);
  const weekEnd = weekEndOf(weekStart);
  const landing = defaultPlanDay(today);
  const [busyId, setBusyId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { carried, thisWeek, undated } = useMemo(() => {
    const active = tasks.filter((t) => stageOf(stateOf(t)) === 'active').sort(compareTasks);
    const carriedOver: ServerTask[] = [];
    const due: ServerTask[] = [];
    const none: ServerTask[] = [];
    // At the weekend the plan is for next week, so anything still open before Monday counts as carried over.
    const cutoff = weekStart > today ? weekStart : today;
    for (const task of active) {
      const day = dueDayOf(task);
      const state = stateOf(task);
      if (!day) {
        if (isOpen(state)) none.push(task);
      } else if (day < cutoff && isOpen(state)) carriedOver.push(task);
      else if (day >= weekStart && day <= weekEnd) due.push(task);
      else if (state === 'returned') carriedOver.push(task);
    }
    return { carried: carriedOver, thisWeek: due, undated: none };
  }, [tasks, today, weekStart, weekEnd]);

  const move = async (task: ServerTask, day: string) => {
    setBusyId(task.id);
    setErrors((e) => ({ ...e, [task.id]: '' }));
    try {
      await setTaskDue(task.id, day);
      await refreshTasks();
      toast(`“${task.title}” is now due ${dayName(day)} ${dateLabel(day)}.`);
    } catch (err) {
      setErrors((e) => ({ ...e, [task.id]: errorText(err) }));
    } finally {
      setBusyId('');
    }
  };

  const moveLabel = landing === today ? 'Do it today' : `Move to ${dayName(landing)}`;
  const name = firstNameOf(user?.name, user?.email);

  const error = (task: ServerTask) => (errors[task.id] ? <p className="sa-form-error" role="alert">{errors[task.id]}</p> : null);
  const moveButton = (task: ServerTask, label: string, busyLabel: string) => task.assigneeId === userId && (
    <button type="button" className="sa-btn is-xs" disabled={busyId === task.id} onClick={() => move(task, landing)}>
      {busyId === task.id ? busyLabel : label}
    </button>
  );

  return (
    <>
      <div className="sa-head-row">
        <div>
          <p className="sa-eyebrow">WEEK OF {dateLabel(weekStart).toUpperCase()}</p>
          <h1 className="sa-serif sa-page-title" style={{ marginTop: 4 }}>Plan your week{name ? `, ${name}` : ''}</h1>
          <p className="sa-hint" style={{ marginTop: 4 }}>See what's waiting, then add anything else you'll work on. It takes a minute.</p>
        </div>
        <div className="sa-head-action">
          <button type="button" className="sa-btn is-dark" onClick={() => openForm({ mode: 'create', status: 'todo', date: landing })}>+ New Task</button>
          <p className="sa-hint">Due {dayName(landing)} {dateLabel(landing)} unless you pick another day.</p>
        </div>
      </div>

      {!tasksLoaded ? (
        <p className="sa-loading" role="status" style={{ marginTop: 18 }}>Loading your tasks…</p>
      ) : (
        <>
          {carried.length > 0 && (
            <section className="sa-week-group" aria-labelledby="plan-carried">
              <h2 id="plan-carried" className="sa-serif">Carried over · {carried.length}</h2>
              <div className="sa-card">
                {carried.map((task) => (
                  <WeekRow key={task.id} task={task} today={today} note={error(task)}>{moveButton(task, moveLabel, 'Moving…')}</WeekRow>
                ))}
              </div>
            </section>
          )}

          <section className="sa-week-group" aria-labelledby="plan-week">
            <h2 id="plan-week" className="sa-serif">Due this week · {thisWeek.length}</h2>
            <div className="sa-card">
              {thisWeek.length === 0 ? (
                <p className="sa-hint" style={{ padding: '14px 20px' }}>Nothing is due this week yet. Use + New Task to plan something.</p>
              ) : thisWeek.map((task) => <WeekRow key={task.id} task={task} today={today} />)}
            </div>
          </section>

          {undated.length > 0 && (
            <section className="sa-week-group" aria-labelledby="plan-undated">
              <h2 id="plan-undated" className="sa-serif">No due date · {undated.length}</h2>
              <div className="sa-card">
                {undated.map((task) => (
                  <WeekRow key={task.id} task={task} today={today} note={error(task)}>{moveButton(task, `Plan it for ${dayName(landing)}`, 'Saving…')}</WeekRow>
                ))}
              </div>
            </section>
          )}

          <div className="sa-week-foot">
            <Link to="/tasks" className="sa-btn is-accent">Done planning</Link>
          </div>
        </>
      )}
    </>
  );
}
