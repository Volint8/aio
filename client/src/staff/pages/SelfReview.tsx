import { useEffect, useId, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { stateOf, type ServerTask } from '../taskModel';
import { errorText } from '../taskApi';
import { RATINGS, REVIEW_CHANGED, useSelfReview, type GoalRating, type RatingValue } from '../reviewApi';
import { appendText, checkDraft, PROMPTS, recordLines } from '../reviewAssist';
import type { GoalWithCycle } from '../goalsModel';
import { dateLabel } from '../week';

const Sparkle = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style={{ color: 'var(--accent)' }} aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
);
const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const changed = () => window.dispatchEvent(new Event(REVIEW_CHANGED));

/** Admins have no self-review of their own: they sign off everyone else's appraisals. */
export default function SelfReview() {
  const { role } = useStaff();
  return role === 'admin' ? <Navigate to="/appraisals" replace /> : <MySelfReview />;
}

/** Self-review: every objective on one page, a rating and the person's own words for each, then send. */
function MySelfReview() {
  const { user } = useAuth();
  const { org, tasks, toast } = useStaff();
  const { goals, info, state, retry, save, submit } = useSelfReview(org?.id);
  const me = user?.id || '';
  const [ratings, setRatings] = useState<GoalRating[]>([]);
  const [loadedFor, setLoadedFor] = useState('');
  const [savedAt, setSavedAt] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!info || loadedFor === info.cycle) return;
    setRatings(info.review?.ratings || []);
    setLoadedFor(info.cycle);
  }, [info, loadedFor]);

  const linkedByGoal = useMemo(() => {
    const map = new Map<string, ServerTask[]>();
    for (const goal of goals) {
      const krIds = new Set(goal.keyResults.map((kr) => kr.id));
      map.set(goal.id, tasks.filter((t) => t.assigneeId === me
        && (stateOf(t) === 'verified' || stateOf(t) === 'submitted')
        && (t.krImpacts || []).some((i) => krIds.has(i.okrKeyResult?.id || i.okrKeyResultId || ''))));
    }
    return map;
  }, [goals, tasks, me]);

  if (state === 'loading' || (info && loadedFor !== info.cycle)) {
    return <p className="sa-loading" role="status">Loading your self-review…</p>;
  }
  if (state === 'error' || !info) {
    return (
      <div className="sa-card sa-pad" role="alert">
        <p style={{ margin: '0 0 12px' }}>We couldn't load your self-review. Check your connection and try again.</p>
        <button type="button" className="sa-btn is-sm" onClick={retry}>Try again</button>
      </div>
    );
  }

  const sent = info.review?.status === 'SUBMITTED';
  const reviewer = info.reviewers.length === 1 ? info.reviewers[0].name : info.reviewers.length ? 'your team lead' : 'your admin';
  const reviewerCap = reviewer.charAt(0).toUpperCase() + reviewer.slice(1);
  const rated = goals.filter((g) => ratings.find((r) => r.goalId === g.id)?.rating).length;
  const due = info.dueDate ? `${dateLabel(info.dueDate.slice(0, 10))} ${info.dueDate.slice(0, 4)}` : '';

  const entryFor = (goal: GoalWithCycle): GoalRating => ratings.find((r) => r.goalId === goal.id) || {
    goalId: goal.id, goalTitle: goal.title, rating: null, achieved: '', blockers: '',
    evidenceIds: (linkedByGoal.get(goal.id) || []).flatMap((t) => (t.attachments || []).map((a) => a.id)),
  };
  const update = (goal: GoalWithCycle, patch: Partial<GoalRating>) => {
    const next = { ...entryFor(goal), ...patch };
    setRatings((list) => [...list.filter((r) => r.goalId !== goal.id), next]);
  };

  const saveDraft = async (goal: GoalWithCycle) => {
    const all = ratings.some((r) => r.goalId === goal.id) ? ratings : [...ratings, entryFor(goal)];
    setBusy(true);
    setError('');
    try {
      await save(all, info.review?.reflection || { proudOf: '', differently: '', support: '' });
      setRatings(all);
      setSavedAt((s) => ({ ...s, [goal.id]: clock() }));
      toast(`Draft saved for “${goal.title}”. Nobody else can see it yet.`);
      changed();
    } catch (err) {
      setError(errorText(err, "Your draft didn't save. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (rated < goals.length) {
      toast(`Rate every objective before sending (${rated} of ${goals.length} rated).`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await save(ratings, info.review?.reflection || { proudOf: '', differently: '', support: '' });
      await submit();
      toast('Self-review sent. Your appraisal is now drafted automatically.');
      changed();
    } catch (err) {
      setError(errorText(err, "It didn't send. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 className="sa-serif sa-page-title">Self-review · {info.cycle}</h1>
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>
        {due ? `Due ${due}. ` : ''}Work through one objective at a time and save a draft as you go. Only you can see your draft. {reviewerCap} sees it after you send it.
      </p>
      {sent && (
        <div className="sa-note is-ok" style={{ marginTop: 16, padding: '14px 18px' }}>
          <strong>Sent to {reviewer}.</strong> Your appraisal is drafted automatically and you'll be notified when it's signed off.
        </div>
      )}
      {goals.length === 0 && (
        <div className="sa-card" style={{ marginTop: 16, padding: 24 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>No objectives to review yet</p>
          <p className="sa-hint" style={{ marginTop: 4 }}>Once OKRs are set for you, they appear here for your self-review.</p>
        </div>
      )}
      {goals.map((goal) => (
        <ReviewItem
          key={goal.id} goal={goal} entry={entryFor(goal)} linked={linkedByGoal.get(goal.id) || []} sent={sent} busy={busy}
          savedAt={savedAt[goal.id]} onChange={(patch) => update(goal, patch)} onSave={() => void saveDraft(goal)}
          onInserted={() => toast('Your record was added at the end of your answer. Edit it however you like.')}
        />
      ))}
      {error && <p className="sa-form-error" role="alert" style={{ marginTop: 12 }}>{error}</p>}
      {!sent && goals.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <button type="button" className="sa-btn is-accent" disabled={busy} onClick={() => void send()}>Send to {reviewer}</button>
          <p className="sa-hint" style={{ marginTop: 6 }}>
            {rated < goals.length
              ? `Rate all ${goals.length} objectives first (${rated} of ${goals.length} done). You can’t edit after sending.`
              : 'You can’t edit after sending. Your appraisal is then drafted automatically.'}
          </p>
        </div>
      )}
    </>
  );
}

type ItemProps = {
  goal: GoalWithCycle; entry: GoalRating; linked: ServerTask[]; sent: boolean; busy: boolean; savedAt?: string;
  onChange: (patch: Partial<GoalRating>) => void; onSave: () => void; onInserted: () => void;
};

function ReviewItem({ goal, entry, linked, sent, busy, savedAt, onChange, onSave, onInserted }: ItemProps) {
  const ids = useId();
  const [showRecord, setShowRecord] = useState(false);
  const [tips, setTips] = useState<string[]>([]);
  const record = recordLines(linked);
  const setNote = (achieved: string) => {
    onChange({ achieved });
    setTips([]);
  };

  return (
    <article className="sa-card sa-review-item" aria-labelledby={`${ids}-h`}>
      <div className="sa-head-row">
        <h2 id={`${ids}-h`} >{goal.title}</h2>
        <span className="sa-mono" style={{ fontSize: 14, fontWeight: 600 }}>{goal.progressPct}% · {goal.verifiedCount} verified tasks</span>
      </div>
      <p className="sa-hint" style={{ marginTop: 4 }}>
        {goal.keyResults.map((k) => k.title).join(' · ') || 'No key results'}. Verified tasks and their evidence are attached to this objective automatically.
      </p>
      <div className="sa-review-fields">
        <div className="sa-review-rating">
          <label htmlFor={`${ids}-r`} className="sa-label">Your rating</label>
          <select
            id={`${ids}-r`} className="sa-select" style={{ width: '100%' }} value={entry.rating || ''} disabled={sent}
            onChange={(e) => onChange({ rating: (e.target.value || null) as RatingValue | null })}
          >
            <option value="">Choose a rating</option>
            {RATINGS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <p className="sa-hint" style={{ marginTop: 6 }}>{RATINGS.find((r) => r.value === entry.rating)?.help || 'How well you met this objective, in your view.'}</p>
        </div>
        <div className="sa-review-note">
          <label htmlFor={`${ids}-n`} className="sa-label">In your own words: what did you achieve, and what got in the way?</label>
          <textarea
            id={`${ids}-n`} rows={5} className="sa-input sa-textarea" value={entry.achieved} disabled={sent} maxLength={5000}
            placeholder="Write it the way you'd explain it to your team lead." onChange={(e) => setNote(e.target.value)}
          />
          {!sent && (
            <>
              <div className="sa-help-row">
                <span className="sa-help-label"><Sparkle />Writing help:</span>
                <button type="button" className="sa-chip is-strong" aria-expanded={showRecord} onClick={() => setShowRecord((v) => !v)}>
                  {showRecord ? 'Hide my record' : 'Show my record'}
                </button>
                {PROMPTS.map(([label, text]) => (
                  <button key={label} type="button" className="sa-chip" onClick={() => setNote(appendText(entry.achieved, `${text}\n`))}>+ {label}</button>
                ))}
                <button type="button" className="sa-chip is-strong" onClick={() => setTips(checkDraft(entry.achieved, linked))}>Check my draft</button>
              </div>
              <p className="sa-hint" style={{ marginTop: 6 }}>The assistant never rewrites your words. It offers facts from your record and questions to answer, and you decide what goes in.</p>
              {showRecord && (
                <div className="sa-box is-soft">
                  <p className="sa-eyebrow" style={{ marginBottom: 6 }}>FROM YOUR RECORD</p>
                  {record.map((line) => <p key={line}>{line}</p>)}
                  {record.length === 0 && <p className="sa-hint">No verified or submitted tasks are linked to this objective yet.</p>}
                  <button
                    type="button" className="sa-btn is-outline is-xs" style={{ marginTop: 8 }} disabled={record.length === 0}
                    onClick={() => { setNote(appendText(entry.achieved, `From my record:\n${record.join('\n')}`)); onInserted(); }}
                  >
                    Insert into my answer
                  </button>
                  <p className="sa-hint" style={{ marginTop: 6 }}>Added at the end as a plain list you can edit or delete.</p>
                </div>
              )}
              {tips.length > 0 && (
                <div className="sa-box is-tips" role="status">
                  <p className="sa-eyebrow" style={{ marginBottom: 6 }}>SUGGESTIONS · YOUR TEXT WAS NOT CHANGED</p>
                  {tips.map((t) => <p key={t}>• {t}</p>)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {!sent && (
        <div className="sa-save-row">
          <button type="button" className="sa-btn is-outline is-sm" disabled={busy} onClick={onSave}>Save draft</button>
          <span className="sa-hint">{savedAt ? `Draft saved at ${savedAt}. Only you can see it.` : 'Not saved yet. Save before moving on so nothing is lost.'}</span>
        </div>
      )}
    </article>
  );
}
