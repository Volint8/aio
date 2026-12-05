import { useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { daysOverdue, dueDayOf, STATE_LABEL, stateOf, type ServerTask } from '../taskModel';
import { greetingFor, homeStats, needsYou, weeklyCard } from '../homeModel';
import { quoteOfTheDay, useGoalSummaries, useQuotes } from '../useHomeData';
import { firstNameOf } from '../format';
import { PlusIcon } from '../icons';

const longDate = (today: string) =>
  new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)))
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export default function Home() {
  const { user } = useAuth();
  const { org, tasks, tasksLoaded, today } = useStaff();
  const navigate = useNavigate();
  const location = useLocation();
  const goals = useGoalSummaries(org?.id);
  const quote = quoteOfTheDay(useQuotes(org?.id), today);

  const attention = useMemo(() => needsYou(tasks, today), [tasks, today]);
  const stats = useMemo(() => homeStats(tasks, today), [tasks, today]);
  const weekly = useMemo(() => weeklyCard(tasks, today), [tasks, today]);

  const memberName = (id?: string | null) => {
    const member = org?.members?.find((m) => m.userId === id);
    return firstNameOf(member?.user?.name, member?.user?.email) || 'Your reviewer';
  };

  const subline = (task: ServerTask) => {
    if (stateOf(task) === 'returned') {
      const who = memberName(task.approvedById);
      return <p className="sa-row-sub">{task.approvalNotes ? `${who}: “${task.approvalNotes}”` : `${who} sent this back. Open it to see why.`}</p>;
    }
    const overdue = daysOverdue(task, today);
    if (overdue > 0) return <p className="sa-row-sub is-overdue">{overdue === 1 ? '1 day overdue' : `${overdue} days overdue`}</p>;
    return <p className="sa-row-sub">{dueDayOf(task) === today ? 'Due today' : ''}</p>;
  };

  const name = firstNameOf(user?.name, user?.email);
  const hour = new Date().getHours();

  return (
    <div className="sa-page sa-home">
      <header className="sa-home-head">
        <div>
          <p className="sa-home-date sa-mono">{longDate(today)}</p>
          <h1>{greetingFor(hour)}{name ? `, ${name}` : ''}</h1>
        </div>
        <button type="button" className="sa-btn is-primary sa-desktop-only" onClick={() => navigate('/tasks/new', { state: { from: location.pathname } })}>
          <PlusIcon size={18} /> New task
        </button>
      </header>

      <div className="sa-home-grid">
        <div className="sa-home-main">
        <section className="sa-home-needs" data-area="needs" aria-labelledby="home-needs">
          <div className="sa-section-head">
            <h2 id="home-needs">Needs you</h2>
            <Link to="/tasks">All tasks</Link>
          </div>
          {!tasksLoaded ? (
            <p className="sa-loading" role="status">Loading your tasks…</p>
          ) : attention.length === 0 ? (
            <div className="sa-card sa-calm">
              <p><strong>Nothing needs you right now.</strong></p>
              <p>No returned, overdue or due-today work. {stats.active > 0 ? <Link to="/tasks">See your {stats.active} active tasks</Link> : <Link to="/tasks/plan">Plan your week</Link>}.</p>
            </div>
          ) : (
            <div className="sa-card sa-rows">
              {attention.map((task) => {
                const state = stateOf(task);
                return (
                  <Link key={task.id} to={`/tasks/${task.id}`} state={{ from: location.pathname }} className="sa-row">
                    <span className="sa-row-main">
                      <span className="sa-row-title">{task.title}</span>
                      {subline(task)}
                    </span>
                    <span className={`sa-pill is-${state}`}>{STATE_LABEL[state]}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section data-area="goals" aria-labelledby="home-goals">
          <div className="sa-section-head">
            <h2 id="home-goals">My goals</h2>
            <Link to="/goals">See all</Link>
          </div>
          {!goals.loaded ? (
            <p className="sa-loading" role="status">Loading your goals…</p>
          ) : goals.failed ? (
            <p className="sa-empty-line">We couldn't load your goals. They'll show here when you're back online.</p>
          ) : goals.data.length === 0 ? (
            <p className="sa-empty-line">No goals yet. Your team lead sets these with you, and verified tasks move them forward.</p>
          ) : (
            <div className="sa-card sa-goals">
              {goals.data.slice(0, 4).map((goal) => (
                <Link key={goal.id} to="/goals" className="sa-goal">
                  <span className="sa-goal-line"><span>{goal.title}</span><span className="sa-mono">{goal.progressPct}%</span></span>
                  <span className="sa-bar" role="progressbar" aria-label={`${goal.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={goal.progressPct}>
                    <span style={{ width: `${Math.max(0, Math.min(100, goal.progressPct))}%` }} />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        </div>
        <div className="sa-home-side">
        {weekly && (
          <Link to={weekly.kind === 'plan' ? '/tasks/plan' : '/tasks/wrap-up'} className="sa-focus" data-area="focus">
            <div>
              <p className="sa-focus-eyebrow">{weekly.kind === 'plan' ? (weekly.nextWeek ? 'Plan next week' : 'Plan your week') : 'Mark your tasks'}</p>
              <p className="sa-focus-title">
                {weekly.kind === 'plan'
                  ? weekly.dueThisWeek || weekly.carried
                    ? `${weekly.dueThisWeek} due${weekly.carried ? ` · ${weekly.carried} carried over` : ''}`
                    : 'Nothing due yet'
                  : `${weekly.open} open this week`}
              </p>
              <p className="sa-focus-sub">
                {weekly.kind === 'plan' ? 'A minute now saves chasing later.' : 'Say what got done before the weekend.'}
              </p>
            </div>
            <span className="sa-focus-cta">{weekly.kind === 'plan' ? 'Plan' : 'Mark tasks'}</span>
          </Link>
        )}

        <section className="sa-stats" data-area="stats" aria-label="Your work at a glance">
          <Link to="/tasks?stage=active" className="sa-stat"><span className="sa-stat-n sa-mono">{stats.active}</span><span>Active</span></Link>
          <Link to="/tasks?stage=submitted" className="sa-stat"><span className="sa-stat-n sa-mono is-amber">{stats.submitted}</span><span>Submitted</span></Link>
          <Link to="/tasks?stage=verified" className="sa-stat"><span className="sa-stat-n sa-mono is-green">{stats.verifiedThisMonth}</span><span>Verified this month</span></Link>
        </section>

        {quote && (
          <section className="sa-quote" data-area="quote" aria-label="Thought for the day">
            <p className="sa-quote-label">Thought for the day · from your organisation</p>
            <blockquote>“{quote.text}”{quote.author && <footer>— {quote.author}</footer>}</blockquote>
          </section>
        )}
        </div>
      </div>
    </div>
  );
}
