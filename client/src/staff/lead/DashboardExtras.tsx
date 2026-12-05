import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { daysOverdue, isOpen, stateOf } from '../taskModel';
import { fetchSeatCap, fetchSignedAppraisals, fetchTeams, useLoad, type SignedAppraisal, type Team } from './leadApi';
import { attentionItems, readyToSign, reviewWordOf, teamsOf, verifyQueue } from './leadModel';
import { useLeadData } from './useLeadData';

/** The lead's strip under the welcome: what's waiting for them to verify, and how the team is doing. */
export function LeadStrip() {
  const { me, role, people, mine, reviews, tasks, today } = useLeadData();
  const queue = verifyQueue(tasks, people, me, role);
  const ids = new Set(mine.map((p) => p.id));
  const teamTasks = tasks.filter((t) => t.assigneeId && ids.has(t.assigneeId));
  const overdue = teamTasks.filter((t) => daysOverdue(t, today) > 0).length;
  const notSent = mine.filter((p) => reviewWordOf(reviews.data, p.id) !== 'sent').length;
  return (
    <section className={`sa-card sa-strip${queue.length ? ' is-waiting' : ''}`}>
      <span className="sa-strip-count" aria-hidden>{queue.length}</span>
      <div className="sa-strip-text">
        <p>{queue.length ? `${queue.length} ${queue.length === 1 ? 'task is' : 'tasks are'} waiting for you to verify` : 'Your team is all caught up'}</p>
        <p className="sa-hint" style={{ marginTop: 2 }}>
          {overdue ? `${overdue} overdue across the team` : 'Nothing overdue in the team'}
          {' · '}
          {notSent ? `${notSent} ${notSent === 1 ? 'self-review' : 'self-reviews'} not sent yet` : 'every self-review is in'}
        </p>
      </div>
      <Link to="/team" className="sa-btn is-dark">Open My Team</Link>
    </section>
  );
}

const NO_TEAMS: Team[] = [];
const NO_SIGNED: SignedAppraisal[] = [];

/** The admin's dashboard: the organisation in four numbers, and what needs attention. */
export function AdminOverview() {
  const { me, role, org, people, cycle, krs, reviews, tasks, today } = useLeadData();
  const teams = useLoad(fetchTeams, org?.id, NO_TEAMS);
  const signed = useLoad(fetchSignedAppraisals, org?.id, NO_SIGNED);
  const cap = useLoad(fetchSeatCap, org?.id, 0);
  const summaries = useMemo(() => teamsOf(teams.data), [teams.data]);
  const signedIds = useMemo(
    () => new Set(signed.data.filter((a) => a.subjectType === 'INDIVIDUAL' && a.cycle === cycle.reviewYear && a.subjectUserId).map((a) => a.subjectUserId as string)),
    [signed.data, cycle.reviewYear],
  );
  const live = tasks.filter((t) => stateOf(t) !== 'cancelled');
  const open = live.filter((t) => isOpen(stateOf(t))).length;
  const overdue = live.filter((t) => daysOverdue(t, today) > 0).length;
  const verified = live.filter((t) => stateOf(t) === 'verified').length;
  const queue = verifyQueue(tasks, people, me, role);
  const items = attentionItems({
    queue, tasks: live, people, teams: summaries, krs,
    readyToSign: readyToSign(people, reviews.data, signedIds).length,
    seats: cap.loaded && cap.data ? { used: people.length, cap: cap.data } : null, today,
  });

  const stats = [
    { label: 'TEAMS', value: teams.loaded ? summaries.length : '…', hint: 'Manage in Teams', to: '/teams' },
    { label: 'PEOPLE', value: people.length, hint: cap.data ? `${people.length} of ${cap.data.toLocaleString()} seats on your plan` : 'Invite people in People', to: cap.data ? '/subscription' : '/people' },
    { label: 'OPEN TASKS', value: open, hint: `${overdue} overdue across the organisation`, to: '/tasks' },
    { label: 'VERIFIED THIS CYCLE', value: verified, hint: 'The evidence behind every appraisal', to: '/tasks?tab=verified', ok: true },
  ];

  return (
    <>
      <section style={{ marginTop: 26 }}>
        <div className="sa-head-row">
          <div>
            <h2 className="sa-serif sa-section-title">Overview</h2>
            <p className="sa-hint" style={{ marginTop: 4 }}>{cycle.line}</p>
          </div>
          <Link to="/teams?new=1" className="sa-btn is-dark">+ Create Team</Link>
        </div>
        <div className="sa-stats">
          {stats.map((s) => (
            <Link key={s.label} to={s.to} className={`sa-stat${s.ok ? ' is-ok' : ''}`}>
              <span className="sa-stat-label">{s.label}</span>
              <span className="sa-stat-value">{s.value}</span>
              <span className="sa-hint">{s.hint}</span>
            </Link>
          ))}
        </div>
      </section>

      <section style={{ marginTop: 26 }}>
        <h2 className="sa-serif sa-section-title">Needs attention</h2>
        <p className="sa-hint" style={{ marginTop: 4 }}>Apraizal checks the whole organisation and lists what’s worth acting on. Each item takes you straight there.</p>
        <div className="sa-card" style={{ marginTop: 12, overflow: 'hidden' }}>
          {items.map((a) => (
            <div key={a.title} className="sa-attn">
              <span className={`sa-dot is-${a.tone}`} aria-hidden />
              <div className="sa-attn-text">
                <p>{a.title}</p>
                <p className="sa-hint" style={{ marginTop: 2 }}>{a.sub}</p>
              </div>
              <Link to={a.to} className="sa-btn is-sm is-outline">{a.action}</Link>
            </div>
          ))}
          {!items.length && <p className="sa-empty">Nothing needs your attention right now.</p>}
        </div>
      </section>
    </>
  );
}
