import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { stateOf } from '../taskModel';
import { PILL_LABEL } from '../tracker';
import { cycleOf, cyclesOf, keyResultValue, type GoalWithCycle } from '../goalsModel';
import { useMyGoals } from '../useMyGoals';
import { reviewerName, teamLeadsOf } from '../taskDetailModel';
import { firstNameOf } from '../format';
import { useTaskForm } from '../taskFormContext';
import AdminOkrs from '../lead/AdminOkrs';

const PILL_COLOR: Record<string, string> = {
  todo: 'var(--muted)', progress: 'var(--ink)', submitted: 'var(--amber-ink)', verified: 'var(--stamp-ink)', returned: 'var(--danger)', hold: 'var(--muted)', cancelled: 'var(--muted)',
};

/** OKRs: the admin's organisation objectives, or the person's own. */
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function Okrs() {
  const { role } = useStaff();
  return role === 'admin' ? <AdminOkrs /> : <MyOkrs />;
}

/** My OKRs: each objective with its key results, and the person's tasks linked to each one. */
function MyOkrs() {
  const { user } = useAuth();
  const { org, role, tasks, today } = useStaff();
  const openForm = useTaskForm();
  const me = user?.id || '';
  const [goals, setGoals] = useState<GoalWithCycle[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [cycle, setCycle] = useState<string | null>(null);
  const { keyResults: linkable } = useMyGoals(org?.id, me, today);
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
  const leads = teamLeadsOf(org, me);
  const lead = reviewerName(org, me);
  const leadFirst = leads.length === 1 ? firstNameOf(leads[0].name) : lead;
  const canAdd = new Set(linkable.map((k) => k.id));
  const linked = (krId: string) => tasks.filter((t) => t.krImpacts?.some((i) => (i.okrKeyResult?.id || i.okrKeyResultId) === krId));

  return (
    <>
      <div className="sa-head-row is-end">
        <div>
          <h1 className="sa-serif sa-page-title">My OKRs{shown ? ` · ${shown}` : ''}</h1>
          <p className="sa-hint" style={{ marginTop: 4 }}>
            {role === 'lead' ? 'Your own OKRs are set by your admin. Set your team’s OKRs from My Team.'
              : leads.length === 1 ? `Your OKRs are set by your team lead, ${leads[0].name}. Ask them if one needs changing.` : 'Your OKRs are set by your team lead. Ask them if one needs changing.'}
          </p>
        </div>
        {cycles.length > 1 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
            Cycle
            <select className="sa-select" value={shown || ''} onChange={(e) => setCycle(e.target.value)}>
              {cycles.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        )}
      </div>

      {state === 'loading' ? (
        <p className="sa-loading" role="status" style={{ marginTop: 18 }}>Loading your OKRs…</p>
      ) : state === 'error' ? (
        <div className="sa-card sa-pad" role="alert" style={{ marginTop: 18 }}>
          <p style={{ margin: '0 0 12px' }}>We couldn't load your OKRs. Check your connection and try again.</p>
          <button type="button" className="sa-btn is-sm" onClick={() => { setState('loading'); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="sa-card" style={{ marginTop: 18, padding: 24 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>No OKRs for you yet</p>
          <p className="sa-hint" style={{ marginTop: 4 }}>{role === 'lead' ? 'Your admin sets your own OKRs. They’ll appear here once they’re set.' : leads.length === 1 ? `${leadFirst} hasn’t set any OKRs for you yet.` : 'Your team lead sets your OKRs. They’ll appear here once they’re set.'}</p>
        </div>
      ) : visible.map((goal) => (
        <article key={goal.id} className="sa-card sa-okr" aria-labelledby={`okr-${goal.id}`}>
          <div className="sa-okr-top">
            <div>
              <p className="sa-eyebrow">
                {goal.scope === 'Personal' ? 'PERSONAL DEVELOPMENT' : `SUPPORTS: ${goal.scope}`}{goal.status === 'COMPLETED' ? ' · CLOSED' : ''}
              </p>
              <h2 id={`okr-${goal.id}`} >{goal.title}</h2>
            </div>
            <span className="sa-okr-pct">{goal.progressPct}%</span>
          </div>
          <div className="sa-bar" role="progressbar" aria-label={`${goal.title} progress`} aria-valuenow={goal.progressPct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${Math.min(100, Math.max(0, goal.progressPct))}%` }} />
          </div>
          {goal.keyResults.map((kr) => {
            const list = linked(kr.id);
            return (
              <div key={kr.id} className="sa-kr">
                <div className="sa-kr-left">
                  <p className="sa-eyebrow">KEY RESULT</p>
                  <p className="sa-kr-title">{kr.title}</p>
                  <p className="sa-kr-metric">{keyResultValue(kr)}</p>
                  {canAdd.has(kr.id) && (
                    <>
                      <button type="button" className="sa-btn is-outline is-sm" onClick={() => openForm({ mode: 'create', keyResultId: kr.id })}>
                        + Add task to this key result
                      </button>
                      <p className="sa-hint" style={{ marginTop: 6 }}>{role === 'lead' ? 'Your admin is alerted about tasks linked to this key result.' : `${cap(leadFirst)} is alerted automatically about tasks linked to this key result.`}</p>
                    </>
                  )}
                </div>
                <div className="sa-kr-right">
                  <p className="sa-eyebrow">LINKED TASKS · {list.length}</p>
                  {list.map((t) => {
                    const s = stateOf(t);
                    return (
                      <Link key={t.id} to={`/tasks/${t.id}`} state={{ from: 'okrs' }} className="sa-kr-task">
                        <span>{t.title}</span>
                        <span className="sa-mono" style={{ fontSize: 10, fontWeight: 600, color: PILL_COLOR[s] }}>{PILL_LABEL[s]}</span>
                      </Link>
                    );
                  })}
                  {list.length === 0 && <p className="sa-hint" style={{ marginTop: 6 }}>No tasks linked yet. Add one to start moving this key result.</p>}
                </div>
              </div>
            );
          })}
        </article>
      ))}
    </>
  );
}
