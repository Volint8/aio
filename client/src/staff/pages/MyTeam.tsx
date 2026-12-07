import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { stateOf } from '../taskModel';
import { doneDayOf } from '../tracker';
import { dateLabel } from '../week';
import { personLine, reviewWordOf, verifyQueue, waitText } from '../lead/leadModel';
import { useLeadData } from '../lead/useLeadData';
import VerifyComposer, { type ComposeKind } from '../lead/VerifyComposer';
const PAGE_SIZE = 5;
/**
 * My Team (a lead) or Team leads (an admin): work waiting to be verified, oldest first, then the people you look after.
 */
export default function MyTeam() {
  const { me, role, people, mine, krs, reviews, tasks, today } = useLeadData();
  const [compose, setCompose] = useState<{ id: string; kind: ComposeKind } | null>(null);
  const admin = role === 'admin';
  const queue = verifyQueue(tasks, people, me, role);

  const [page, setPage] = useState(0);

const pages = Math.max(
    1,
    Math.ceil(queue.length / PAGE_SIZE)
);

const current = Math.min(page, pages - 1);

const shown = queue.slice(
    current * PAGE_SIZE,
    (current + 1) * PAGE_SIZE
);

const changePage = (nextPage: number) => {
    setCompose(null);
    setPage(nextPage);
};

  if (role === 'member') return <Navigate to="/home" replace />;
  return (
    <>
      <h1 className="sa-serif sa-page-title">{admin ? 'Team leads' : 'My Team'}</h1>
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>
        {admin
          ? 'Team leads verify their own teams. You verify the leads’ own work, set their OKRs and look after their appraisals.'
          : 'Two jobs live here: check work your team has finished, and look after each person’s tasks, OKRs and self-review.'}
      </p>

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 26 }}>
        Waiting for you to verify <span className="sa-mono" style={{ fontSize: 15, color: 'var(--wait)' }}>{queue.length}</span>
      </h2>
      <p className="sa-hint" style={{ marginTop: 4 }}>Verify it if it’s done. Return it with a comment if something needs changing. Oldest first.</p>

      {shown.map((t) => {
        const owner = people.find((p) => p.id === t.assigneeId);
        const first = owner?.first || 'They';
        const wait = waitText(t, today);
        const done = doneDayOf(t);
        const kr = t.krImpacts?.find((i) => i.okrKeyResult)?.okrKeyResult?.title;
        const evidence = t.attachments?.length || 0;
        const open = compose?.id === t.id ? compose : null;
        return (
          <article key={t.id} className="sa-card sa-queue-card">
            <div className="sa-queue-top">
              <div className="sa-queue-who">
                <span className="sa-initials" aria-hidden>{owner?.initials || '?'}</span>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13 }}><strong>{owner?.name || 'Someone'}</strong>{done ? ` · finished ${dateLabel(done)}` : ''}</p>
                  <Link to={`/tasks/${t.id}`} state={{ from: 'team' }} className="sa-queue-title">{t.title}</Link>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className={`sa-wait${wait.long ? ' is-long' : ''}`}>{wait.text}</span>
                {t.loggedAfterFact && <span className="sa-hint" style={{ display: 'block' }}>Logged after the fact</span>}
              </div>
            </div>
            {t.description?.trim() && <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--text-2)' }}>{t.description.split('\n')[0]}</p>}
            <div className="sa-queue-meta">
              <span>OKR: <strong>{kr || 'General (no OKR)'}</strong></span>
              <span>Evidence: <strong className="sa-mono">{evidence}</strong></span>
            </div>
            {open ? (
              <VerifyComposer task={t} ownerFirst={first} kind={open.kind} onCancel={() => setCompose(null)} onDone={() => setCompose(null)} />
            ) : (
              <>
                <div className="sa-queue-actions">
                  <button type="button" className="sa-btn is-sm is-ok" onClick={() => setCompose({ id: t.id, kind: 'verify' })}>Verify</button>
                  <button type="button" className="sa-btn is-sm is-danger-outline" onClick={() => setCompose({ id: t.id, kind: 'return' })}>Return with comment</button>
                  <Link to={`/tasks/${t.id}`} state={{ from: 'team' }} className="sa-btn is-sm">Open task</Link>
                </div>
                <p className="sa-hint" style={{ marginTop: 8 }}>
                  {evidence
                    ? `${first} attached ${evidence} evidence ${evidence === 1 ? 'item' : 'items'}. Open the task to see them.`
                    : 'No evidence attached. You can still verify, or return it and ask for some.'}
                </p>
              </>
            )}
          </article>
        );
      })}
      {queue.length === 0 && (
        <div className="sa-card sa-pad" style={{ marginTop: 12 }}>
          <p className="sa-serif" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>All caught up</p>
          <p className="sa-hint" style={{ marginTop: 4 }}>Nothing is waiting for you. You’ll be notified when someone submits work.</p>
        </div>
      )}

      {pages > 1 && (
    <nav className="sa-pager" aria-label="Verification task pages">
        <span className="sa-hint">
            Showing {current * PAGE_SIZE + 1}–
            {Math.min(queue.length, (current + 1) * PAGE_SIZE)}
            {' '}of {queue.length} tasks
        </span>

        <div className="sa-pager-btns">
            <button
                type="button"
                className="sa-btn is-sm"
                disabled={current === 0}
                onClick={() => changePage(current - 1)}
            >
                Previous
            </button>

            {Array.from({ length: pages }, (_, i) => (
                <button
                    key={i}
                    type="button"
                    className={`sa-btn is-sm${i === current ? ' is-dark' : ''}`}
                    aria-current={i === current ? 'page' : undefined}
                    aria-label={`Page ${i + 1}`}
                    onClick={() => changePage(i)}
                >
                    {i + 1}
                </button>
            ))}

            <button
                type="button"
                className="sa-btn is-sm"
                disabled={current >= pages - 1}
                onClick={() => changePage(current + 1)}
            >
                Next
            </button>
        </div>
    </nav>
)}

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 30 }}>{admin ? 'Your team leads' : 'People'}</h2>
      <p className="sa-hint" style={{ marginTop: 4 }}>
        {admin
          ? 'Open a lead to see their own tasks and OKRs. To see their whole team, use Teams. Members whose team has no lead are listed here too.'
          : 'Open someone to see their tasks, set their OKRs or check their self-review.'}
      </p>
      <div className="sa-card sa-people">
        {mine.map((p) => {
          const line = personLine(p.id, tasks.filter((t) => stateOf(t) !== 'cancelled'), krs, reviewWordOf(reviews.data, p.id), today);
          const title = admin && p.role === 'TEAM_LEAD' ? `${p.teamNames[0] || 'Team'} lead` : p.title;
          return (
            <Link key={p.id} to={`/team/${p.id}`} className="sa-person-row">
              <span className="sa-initials" aria-hidden>{p.initials}</span>
              <span className="sa-person-text">
                <span className="sa-person-name">{p.name} <span>· {title}</span></span>
                <span className={`sa-person-line${line.alert ? ' is-alert' : ''}`}>{line.text}</span>
              </span>
              <span className="sa-open" aria-hidden>Open →</span>
            </Link>
          );
        })}
        {mine.length === 0 && (
          <p className="sa-empty">{admin ? 'No team leads yet. Choose a lead when you create a team.' : 'Nobody is in your team yet. Your admin adds people to teams.'}</p>
        )}
      </div>
    </>
  );
}
