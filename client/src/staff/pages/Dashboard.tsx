import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { stateOf } from '../taskModel';
import { comingUp, focusStats, isMineToOwn, isOverdue, PILL_LABEL, timelineText } from '../tracker';
import { reviewerName } from '../taskDetailModel';
import { useGoalSummaries, useQuotes } from '../useHomeData';
import { firstNameOf } from '../format';
import { useTaskForm } from '../taskFormContext';
import FocusStats from '../components/FocusStats';
import { AdminOverview, LeadStrip } from '../lead/DashboardExtras';

/**
 * Dashboard: the greeting and thought for the week, then My Focus, Coming up and My OKRs. A team lead also sees what's
 * waiting for them to verify; an admin sees the organisation's overview and what needs attention instead.
 */
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export default function Dashboard() {
  const { user } = useAuth();
  const { org, role, tasks, tasksLoaded, today } = useStaff();
  const openForm = useTaskForm();
  const me = user?.id || '';
  const own = useMemo(() => tasks.filter((t) => isMineToOwn(t, me)), [tasks, me]);
  const reviewer = reviewerName(org, me);
  const stats = focusStats(own, today, reviewer);
  const upcoming = comingUp(own, today);
  const quote = useQuotes(org?.id)[0];
  const goals = useGoalSummaries(org?.id);

  return (
    <>
      <section className="sa-greet">
        <h1 className="sa-page-title">{greeting()}, {firstNameOf(user?.name, user?.email)}</h1>
        <p className="sa-hint">
          {new Date(`${today}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' })}{' '}
          <span className="sa-mono">{new Date(`${today}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          {org?.name ? ` · ${org.name}` : ''}
        </p>
        {quote && (
          <blockquote className="sa-greet-quote">
            <p>“{quote.text}”</p>
            <footer>{quote.author ? `${quote.author}` : `Thought for the week, shared by ${org?.name || 'your organisation'}`}</footer>
          </blockquote>
        )}
      </section>

      {role === 'admin' ? <AdminOverview /> : (
      <>
      {role === 'lead' && <LeadStrip />}

      <section style={{ marginTop: 32 }}>
        <div className="sa-head-row">
          <div>
            <h2 className="sa-section-title">My Focus</h2>
            <p className="sa-hint" style={{ marginTop: 4 }}>Tap a card to open those tasks in Trackers.</p>
          </div>
          <div className="sa-head-action">
            <button type="button" className="sa-btn is-dark" onClick={() => openForm({ mode: 'create' })}>+ New Task</button>
            <p className="sa-hint">{role === 'lead' ? 'Plan your own work, or assign a task to someone.' : 'Plan new work or log work you’ve already done.'}</p>
          </div>
        </div>
        <FocusStats stats={stats} />
      </section>

      <div className="sa-dash-cols">
        <section className="sa-card sa-coming" aria-labelledby="coming-up">
          <div className="sa-card-head">
            <h2 id="coming-up" >Coming up</h2>
            <Link to="/tasks" className="sa-link">Open Trackers</Link>
          </div>
          {!tasksLoaded ? (
            <p className="sa-loading" style={{ padding: '16px 20px' }}>Loading your tasks…</p>
          ) : upcoming.length === 0 ? (
            <p className="sa-empty">Nothing due soon. Use + New Task to plan or log work.</p>
          ) : upcoming.map((t) => {
            const state = stateOf(t);
            return (
              <Link key={t.id} to={`/tasks/${t.id}`} state={{ from: 'dash' }} className="sa-row-btn">
                <span className="sa-row-title">{t.title}</span>
                <span className={`sa-pill is-${state}`}>{PILL_LABEL[state]}</span>
                <span className={`sa-row-due${isOverdue(t, today) ? ' is-late' : ''}`}>{timelineText(t, today)}</span>
              </Link>
            );
          })}
          <p className="sa-hint" style={{ margin: 0, padding: '12px 20px' }}>Your open tasks with deadlines coming up, soonest first. Overdue tasks are under Overdue in My Focus.</p>
        </section>

        <section className="sa-card sa-mini-okrs" aria-labelledby="my-okrs">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 id="my-okrs" >My OKRs</h2>
            <Link to="/goals" className="sa-link">View all</Link>
          </div>
          {goals.data.map((g) => (
            <div key={g.id} className="sa-mini-okr">
              <div className="sa-mini-okr-line"><span>{g.title}</span><span className="sa-mono">{g.progressPct}%</span></div>
              <div className="sa-bar" role="progressbar" aria-label={g.title} aria-valuenow={g.progressPct} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${Math.max(0, Math.min(100, g.progressPct))}%` }} />
              </div>
            </div>
          ))}
          {goals.loaded && goals.data.length === 0 && (
            <p className="sa-hint" style={{ marginTop: 10 }}>{goals.failed ? "Your OKRs didn't load. Refresh to try again." : role === 'lead' ? 'No OKRs for you yet. Your admin sets them.' : 'No OKRs for you yet. Your team lead sets them.'}</p>
          )}
          <p className="sa-hint" style={{ marginTop: 10 }}>{role === 'lead' ? 'Your admin checks in on your key results. Verified tasks are the evidence.' : 'Progress moves when your team lead checks in on a key result. Verified tasks are the evidence.'}</p>
        </section>
      </div>
      </>
      )}
    </>
  );
}
