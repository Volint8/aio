import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { compareTasks, dueDayOf, isOpen, stageOf, stateOf, type ServerTask } from '../taskModel';
import { errorText, setTaskDue } from '../taskApi';
import { useMyGoals } from '../useMyGoals';
import { dateLabel, dayName, defaultPlanDay, planWeekOf, weekEndOf, workDays } from '../week';
import { firstNameOf } from '../format';
import TaskCard from '../components/TaskCard';
import QuickAdd from '../components/QuickAdd';

/** Monday's prompt lands here: see what's carried over and due, then add the rest of the week in a few taps. */
export default function PlanWeek() {
  const { user } = useAuth();
  const { org, tasks, tasksLoaded, today, refreshTasks, toast } = useStaff();
  const userId = user?.id || '';
  const weekStart = planWeekOf(today);
  const weekEnd = weekEndOf(weekStart);
  const days = workDays(weekStart);
  const landing = defaultPlanDay(today);
  const { keyResults } = useMyGoals(org?.id, userId, today);
  const [busyId, setBusyId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [addedIds, setAddedIds] = useState<string[]>([]);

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

  return (
    <div className="sa-page sa-narrow">
      <header className="sa-page-head">
        <p className="sa-eyebrow">Week of {dateLabel(weekStart)}</p>
        <h1>Plan your week{name ? `, ${name}` : ''}</h1>
        <p className="sa-lede">See what's waiting, then add anything else you'll work on. It takes a minute.</p>
      </header>

      {!tasksLoaded ? (
        <p className="sa-loading" role="status">Loading your tasks…</p>
      ) : (
        <>
          {carried.length > 0 && (
            <section className="sa-group" aria-labelledby="plan-carried">
              <h2 id="plan-carried" className="sa-group-title is-attention">Carried over · {carried.length}</h2>
              <div className="sa-stack">
                {carried.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    today={today}
                    userId={userId}
                    status={errors[task.id] ? <p className="sa-form-error" role="alert">{errors[task.id]}</p> : null}
                    actions={task.assigneeId === userId && (
                      <button type="button" className="sa-btn is-small" disabled={busyId === task.id} onClick={() => move(task, landing)}>
                        {busyId === task.id ? 'Moving…' : moveLabel}
                      </button>
                    )}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="sa-group" aria-labelledby="plan-week">
            <h2 id="plan-week" className="sa-group-title">Due this week · {thisWeek.length}</h2>
            {thisWeek.length === 0 ? (
              <p className="sa-empty-line">Nothing is due this week yet.</p>
            ) : (
              <div className="sa-stack">
                {thisWeek.map((task) => (
                  <TaskCard key={task.id} task={task} today={today} userId={userId} status={addedIds.includes(task.id) ? <p className="sa-task-flag">Just added</p> : null} />
                ))}
              </div>
            )}
          </section>

          {undated.length > 0 && (
            <section className="sa-group" aria-labelledby="plan-undated">
              <h2 id="plan-undated" className="sa-group-title">No due day · {undated.length}</h2>
              <div className="sa-stack">
                {undated.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    today={today}
                    userId={userId}
                    status={errors[task.id] ? <p className="sa-form-error" role="alert">{errors[task.id]}</p> : null}
                    actions={task.assigneeId === userId && (
                      <button type="button" className="sa-btn is-small" disabled={busyId === task.id} onClick={() => move(task, landing)}>
                        {busyId === task.id ? 'Saving…' : `Plan it for ${dayName(landing)}`}
                      </button>
                    )}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="sa-group" aria-labelledby="plan-add">
            <h2 id="plan-add" className="sa-group-title">Add to this week</h2>
            {org && userId && (
              <div className="sa-card sa-pad">
                <QuickAdd
                  mode="plan"
                  organizationId={org.id}
                  userId={userId}
                  today={today}
                  days={days}
                  defaultDay={landing}
                  keyResults={keyResults}
                  onCreated={(task) => {
                    setAddedIds((ids) => [...ids, task.id]);
                    void refreshTasks();
                  }}
                />
              </div>
            )}
          </section>

          <div className="sa-page-foot">
            <Link to="/tasks" className="sa-btn is-primary">Done planning</Link>
          </div>
        </>
      )}
    </div>
  );
}
