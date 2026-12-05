import { useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { useStaff } from '../staffContext';
import { useTaskForm } from '../taskFormContext';
import { compareTasks, daysOverdue, dueDayOf, isOpen, stateOf } from '../taskModel';
import { PILL_LABEL, priorityOf } from '../tracker';
import { dateLabel } from '../week';
import AlertModal from '../lead/AlertModal';
import { ALERT_PRESETS, type AlertRequest } from '../lead/leadText';
import KrComments from '../lead/KrComments';
import OkrModal from '../lead/OkrModal';
import ReadReviewModal from '../lead/ReadReviewModal';
import { checkInKeyResult, sendAlert, type BoardKeyResult } from '../lead/leadApi';
import { looksAfter, reviewWordOf, verifierOf } from '../lead/leadModel';
import { reviewOf, useLeadData, useSubmittedReviews } from '../lead/useLeadData';
import { errorText } from '../taskApi';

type From = { from?: 'teamDetail'; teamId?: string; teamName?: string } | null;

const REVIEW = {
  sent: { label: 'SELF-REVIEW SENT', tone: 'is-ok' },
  draft: { label: 'SELF-REVIEW IN PROGRESS', tone: 'is-wait' },
  none: { label: 'SELF-REVIEW NOT STARTED', tone: '' },
} as const;

/** One person, for their lead or the admin: their OKRs, their tasks by stage, and their self-review. */
export default function Person() {
  const { personId = '' } = useParams();
  const from = (useLocation().state as From) || null;
  const { org, toast } = useStaff();
  const openForm = useTaskForm();
  const { me, role, people, cycle, board, krs, reviews, tasks, today } = useLeadData();
  const submitted = useSubmittedReviews(cycle.reviewYear);
  const [okrOpen, setOkrOpen] = useState(false);
  const [alert, setAlert] = useState<AlertRequest | null>(null);
  const [reading, setReading] = useState(false);
  const [reminded, setReminded] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const admin = role === 'admin';

  if (role === 'member') return <Navigate to="/home" replace />;
  const person = people.find((p) => p.id === personId);
  const backTo = from?.from === 'teamDetail' && from.teamId ? `/teams/${from.teamId}` : '/team';
  const backLabel = from?.from === 'teamDetail' ? `Back to ${from.teamName || 'team'}` : admin ? 'Back to Team leads' : 'Back to My Team';
  const back = <Link to={backTo} className="sa-back">← {backLabel}</Link>;

  if (!person) {
    return (
      <>
        {back}
        <div className="sa-card sa-pad" style={{ marginTop: 12 }}>
          <p style={{ margin: 0, fontWeight: 600 }}>{org ? 'We couldn’t find this person.' : 'Loading…'}</p>
          {org && <p className="sa-hint" style={{ marginTop: 4 }}>They may have left the organisation, or aren’t in a team you look after.</p>}
        </div>
      </>
    );
  }

  const canManage = looksAfter(people, me, role, person.id);
  const verifier = verifierOf(people, person.id);
  const own = tasks.filter((t) => t.assigneeId === person.id && stateOf(t) !== 'cancelled').sort(compareTasks);
  const mineKrs = krs.filter((k) => k.assignee?.id === person.id);
  const word = reviewWordOf(reviews.data, person.id);
  const groups = [
    { label: 'WAITING TO BE VERIFIED', color: 'var(--wait)', items: own.filter((t) => stateOf(t) === 'submitted'), empty: 'Nothing waiting.' },
    { label: 'OPEN', color: 'var(--muted-2)', items: own.filter((t) => isOpen(stateOf(t)) || stateOf(t) === 'hold'), empty: 'No open tasks.' },
    { label: 'VERIFIED', color: 'var(--ok)', items: own.filter((t) => stateOf(t) === 'verified'), empty: 'Nothing verified yet this cycle.' },
  ];

  const remind = async () => {
    if (!org || reminded) return;
    try {
      await sendAlert(org.id, { type: 'INDIVIDUAL', id: person.id }, cycle.reviewDueText
        ? `Friendly reminder that your self-review is due ${cycle.reviewDueText}.`
        : ALERT_PRESETS[2].text, '/review');
      setReminded(true);
      toast(`Reminder sent to ${person.first}.`);
    } catch (err) {
      toast(errorText(err, 'The reminder didn’t send. Try again.'));
    }
  };

  const checkIn = async (k: BoardKeyResult, change: number) => {
    if (!org || checking) return;
    const next = Math.max(0, Math.min(100, k.progressPct + change));
    if (next === k.progressPct) return;
    setChecking(k.id);
    try {
      await checkInKeyResult(org.id, k.id, next);
      board.reload();
      toast(`Progress for “${k.title}” updated. ${person.first} sees the new figure.`);
    } catch (err) {
      toast(errorText(err, 'The check-in didn’t save. Try again.'));
    } finally {
      setChecking(null);
    }
  };

  let reviewHint: string;
  if (admin) {
    reviewHint = word === 'sent'
      ? 'The appraisal drafts itself now that the self-review is in. You sign it off.'
      : `The appraisal drafts itself when the self-review is sent, or on ${cycle.endText} when the cycle closes. You sign it off.`;
  } else if (word === 'sent') reviewHint = `${person.first} has sent it. Their appraisal is drafted automatically for the admin to sign off.`;
  else if (word === 'draft') reviewHint = `${person.first} has started. Drafts stay private until they send it.`;
  else reviewHint = `${person.first} hasn’t started yet.`;

  return (
    <>
      {back}
      <section className="sa-card sa-pad" style={{ marginTop: 8 }}>
        <div className="sa-person-head">
          <span className="sa-initials" aria-hidden>{person.initials}</span>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <h1 className="sa-serif" style={{ margin: 0, fontSize: 26 }}>{person.name}</h1>
            <p className="sa-hint" style={{ marginTop: 2, fontSize: 13 }}>{person.title} · {person.teamNames.length ? person.teamNames.map((n) => `${n} team`).join(', ') : 'No team'}</p>
          </div>
          {canManage && (
            <div className="sa-person-actions">
              <button type="button" className="sa-btn is-sm is-dark" onClick={() => openForm({ mode: 'create', status: 'todo', assignee: { id: person.id, name: person.name } })}>Assign task</button>
              <button type="button" className="sa-btn is-sm is-outline" onClick={() => setOkrOpen(true)}>Set OKR</button>
              <button type="button" className="sa-btn is-sm" onClick={() => setAlert({ toName: person.name, targets: [{ type: 'INDIVIDUAL', id: person.id }] })}>Send alert</button>
            </div>
          )}
        </div>
        <p className="sa-hint" style={{ marginTop: 12 }}>
          {canManage
            ? `You can verify or return ${person.first}’s finished work, assign them tasks, set their OKRs and check in on progress. Only ${person.first} can change the status of their own tasks.`
            : `You can see ${person.first}’s work here. ${verifier.id ? `${verifier.name.split(' ')[0]}, their team lead, verifies it and sets their OKRs.` : ''}`}
        </p>
      </section>

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 24 }}>{person.first}’s OKRs</h2>
      {board.failed && <p className="sa-form-error" role="alert">OKRs didn’t load. <button type="button" className="sa-link" onClick={board.reload}>Try again</button></p>}
      {mineKrs.map((k) => (
        <article key={k.id} className="sa-card sa-kr-card">
          <div className="sa-kr-card-top">
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>
              <p style={{ fontSize: 15, fontWeight: 700 }}>{k.objective}</p>
              <p style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 2 }}>KR: {k.title}</p>
              <p className="sa-hint" style={{ marginTop: 2 }}>
                {k.baseline ? `Started at: ${k.baseline} · ` : ''}{k.taskCount} linked {k.taskCount === 1 ? 'task' : 'tasks'}, {k.verifiedCount} verified
              </p>
            </div>
            {canManage ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button type="button" className="sa-step-btn" aria-label={`Lower progress of ${k.title} by 10`} disabled={checking !== null || k.progressPct <= 0} onClick={() => void checkIn(k, -10)}>−</button>
                <span className="sa-mono" style={{ minWidth: 52, textAlign: 'center', fontSize: 20, fontWeight: 600 }}>{k.progressPct}%</span>
                <button type="button" className="sa-step-btn" aria-label={`Raise progress of ${k.title} by 10`} disabled={checking !== null || k.progressPct >= 100} onClick={() => void checkIn(k, 10)}>+</button>
              </div>
            ) : (
              <span className="sa-mono" style={{ fontSize: 20, fontWeight: 600 }}>{k.progressPct}%</span>
            )}
          </div>
          <div className="sa-bar" role="progressbar" aria-label={`${k.title} progress`} aria-valuenow={k.progressPct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${Math.min(100, Math.max(0, k.progressPct))}%` }} />
          </div>
          <KrComments kr={k} onPosted={board.reload} />
        </article>
      ))}
      {board.loaded && !mineKrs.length && <p className="sa-hint" style={{ marginTop: 8 }}>No OKRs yet. Without one, {person.first}’s tasks can’t count towards a goal.</p>}
      {canManage && mineKrs.length > 0 && (
        <p className="sa-hint" style={{ marginTop: 10 }}>Use − and + for a progress check-in. {person.first} sees the new figure on their OKRs page.</p>
      )}

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 28 }}>{person.first}’s tasks</h2>
      <p className="sa-hint" style={{ marginTop: 4 }}>Open a task to see the detail. Only {person.first} can change the status of their own tasks.</p>
      {groups.map((g) => (
        <div key={g.label} className="sa-card" style={{ marginTop: 12, overflow: 'hidden' }}>
          <p className="sa-mono" style={{ margin: 0, padding: '10px 18px', background: 'var(--soft)', fontSize: 11, fontWeight: 600, letterSpacing: 1, color: g.color }}>{g.label} · {g.items.length}</p>
          {g.items.map((t) => {
            const s = stateOf(t);
            const over = daysOverdue(t, today);
            const due = dueDayOf(t);
            return (
              <Link key={t.id} to={`/tasks/${t.id}`} state={{ from: 'person', personId: person.id }} className="sa-person-row" style={{ padding: '12px 18px', borderTop: '1px solid var(--rule)', borderBottom: 0 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</span>
                <span className={`sa-pill is-${s}`}>{PILL_LABEL[s]}</span>
                <span className="sa-mono" style={{ width: 84, textAlign: 'right', fontSize: 13, color: over > 0 ? 'var(--danger)' : 'var(--muted-2)' }}>
                  {over > 0 ? `${over}d late` : due ? dateLabel(due) : priorityOf(t)}
                </span>
              </Link>
            );
          })}
          {!g.items.length && <p className="sa-hint" style={{ margin: 0, padding: '12px 18px' }}>{g.empty}</p>}
        </div>
      ))}

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 28 }}>Self-review and appraisal</h2>
      <div className="sa-card sa-review-status">
        <span className={`sa-badge ${REVIEW[word].tone}`}>{REVIEW[word].label}</span>
        <p className="sa-hint" style={{ margin: 0, fontSize: 13 }}>{reviewHint}</p>
        {admin ? (
          <Link to={`/appraisals?person=${person.id}`} className="sa-btn is-sm is-outline">Open appraisal</Link>
        ) : word === 'sent' ? (
          <button type="button" className="sa-btn is-sm is-outline" onClick={() => setReading(true)}>Read self-review</button>
        ) : canManage ? (
          <button type="button" className="sa-btn is-sm is-outline" onClick={() => void remind()} disabled={reminded}>{reminded ? 'Reminder sent' : 'Send reminder'}</button>
        ) : null}
      </div>

      {okrOpen && <OkrModal person={person} objectives={board.data.objectives} onClose={() => setOkrOpen(false)} onSaved={board.reload} />}
      {alert && <AlertModal request={alert} onClose={() => setAlert(null)} />}
      {reading && <ReadReviewModal person={person} review={reviewOf(submitted.data, person.id)} onClose={() => setReading(false)} />}
    </>
  );
}
