import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { useStaff } from '../staffContext';
import { STATE_LABEL, stateOf } from '../taskModel';
import { cycleOf, cyclesOf, keyResultValue, plural, type GoalWithCycle } from '../goalsModel';

/** My goals: each goal with its key results, how far verified work has moved them, and the tasks linked to them. */
export default function Goals() {
  const { org, tasks, tasksLoaded } = useStaff();
  const [goals, setGoals] = useState<GoalWithCycle[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [cycle, setCycle] = useState<string | null>(null);
  const orgId = org?.id;
  // Goals move when tasks are verified, so fetch again when the task list changes.
  const taskStamp = useMemo(() => tasks.map((t) => `${t.id}:${t.updatedAt}`).join(), [tasks]);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    api.get(`/orgs/${orgId}/my-goals`, { params: { cycles: 'all' } })
      .then((res) => {
        if (cancelled) return;
        setGoals(Array.isArray(res.data) ? res.data : []);
        setState('ready');
      })
      .catch(() => !cancelled && setState((s) => (s === 'ready' ? s : 'error')));
    return () => {
      cancelled = true;
    };
  }, [orgId, attempt, taskStamp]);

  const { cycles, current } = useMemo(() => cyclesOf(goals), [goals]);
  const shown = cycle && cycles.includes(cycle) ? cycle : current;
  const visible = goals.filter((g) => cycleOf(g) === shown);

  return (
    <div className="sa-page sa-narrow">
      <header className="sa-goals-head">
        <div>
          <h1>My goals</h1>
          <p className="sa-lede">Set with your team lead. Verified tasks move them forward.</p>
        </div>
        {cycles.length > 1 && (
          <label className="sa-cycle">
            <span>Cycle</span>
            <select className="sa-input" value={shown || ''} onChange={(e) => setCycle(e.target.value)}>
              {cycles.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        )}
      </header>

      {state === 'loading' ? (
        <p className="sa-loading" role="status">Loading your goals…</p>
      ) : state === 'error' ? (
        <div className="sa-error" role="alert">
          <p>We couldn't load your goals. Check your connection and try again.</p>
          <button type="button" className="sa-btn" onClick={() => { setState('loading'); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="sa-list-empty sa-card">
          <h2>No goals yet</h2>
          <p>Your team lead sets goals with you. Once they do, they show here, and every task you link and get verified moves them forward.</p>
        </div>
      ) : (
        <div className="sa-goal-cards">
          {visible.map((goal) => (
            <article key={goal.id} className="sa-card sa-goal-card" aria-labelledby={`goal-${goal.id}`}>
              <div className="sa-goal-card-top">
                <div>
                  <p className="sa-eyebrow">{goal.scope}{goal.status === 'COMPLETED' ? ' · Closed' : ''}</p>
                  <h2 id={`goal-${goal.id}`}>{goal.title}</h2>
                </div>
                <span className="sa-goal-pct sa-mono">{goal.progressPct}%</span>
              </div>
              <span className="sa-bar" role="progressbar" aria-label={`${goal.title} progress`} aria-valuenow={goal.progressPct} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${Math.min(100, Math.max(0, goal.progressPct))}%` }} />
              </span>

              <ul className="sa-krs">
                {goal.keyResults.map((kr) => {
                  const linked = tasks.filter((t) => (t.krImpacts || []).some((i) => (i.okrKeyResult?.id || i.okrKeyResultId) === kr.id));
                  return (
                    <li key={kr.id}>
                      <div className="sa-kr-line">
                        <span className="sa-kr-title">{kr.title}</span>
                        <span className="sa-mono sa-kr-value">{keyResultValue(kr)}</span>
                      </div>
                      {tasksLoaded && linked.length > 0 && (
                        <details className="sa-kr-tasks">
                          <summary>Linked tasks · {linked.length}</summary>
                          <ul>
                            {linked.map((t) => {
                              const s = stateOf(t);
                              return (
                                <li key={t.id}>
                                  <Link to={`/tasks/${t.id}`} state={{ from: '/goals' }}>{t.title}</Link>
                                  <span className={`sa-pill is-${s}`}>{STATE_LABEL[s]}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>

              <p className="sa-goal-foot">
                <span className="sa-mono">{plural(goal.taskCount, 'task')} · {goal.verifiedCount} verified</span>
                <span className="sa-mono">{plural(goal.evidenceCount, 'evidence file')}</span>
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
