import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStaff } from '../staffContext';
import { BackIcon } from '../icons';
import { stateOf } from '../taskModel';
import { evidenceName } from '../taskDetailModel';
import { errorText } from '../taskApi';
import { keyResultValue } from '../goalsModel';
import {
  EMPTY_REFLECTION, RATINGS, ratingLabel, useSelfReview, type GoalRating, type Reflection,
} from '../reviewApi';

/**
 * The self-review, one step at a time: each goal (rating, what you achieved, what got in the way, evidence),
 * then a short reflection, then a last look before sending. Every Next saves a draft.
 */
export default function SelfReview() {
  const { org, tasks } = useStaff();
  const { goals, info, state, retry, save, submit } = useSelfReview(org?.id);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const ids = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [ratings, setRatings] = useState<GoalRating[]>([]);
  const [reflection, setReflection] = useState<Reflection>(EMPTY_REFLECTION);
  const [loadedFor, setLoadedFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Start from what was saved, once.
  useEffect(() => {
    if (!info || loadedFor === info.cycle) return;
    setRatings(info.review?.ratings || []);
    setReflection({ ...EMPTY_REFLECTION, ...(info.review?.reflection || {}) });
    setLoadedFor(info.cycle);
  }, [info, loadedFor]);

  const total = goals.length;
  const step = Math.min(Math.max(Number(params.get('step')) || 0, 0), total + 1);
  const sent = info?.review?.status === 'SUBMITTED';
  const reviewer = info?.reviewers.length === 1 ? info.reviewers[0].name : 'your team lead';

  useEffect(() => {
    headingRef.current?.focus();
    setError('');
  }, [step]);

  // Evidence from verified tasks linked to each goal's key results.
  const evidenceByGoal = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string; task: string }>>();
    for (const goal of goals) {
      const krIds = new Set(goal.keyResults.map((kr) => kr.id));
      const items: Array<{ id: string; name: string; task: string }> = [];
      for (const task of tasks) {
        if (stateOf(task) !== 'verified') continue;
        if (!(task.krImpacts || []).some((i) => krIds.has(i.okrKeyResult?.id || i.okrKeyResultId || ''))) continue;
        for (const a of task.attachments || []) items.push({ id: a.id, name: evidenceName(a), task: task.title });
      }
      map.set(goal.id, items);
    }
    return map;
  }, [goals, tasks]);

  if (state === 'loading' || (info && loadedFor !== info.cycle)) {
    return <div className="sa-page sa-narrow"><p className="sa-loading" role="status">Loading your self-review…</p></div>;
  }
  if (state === 'error' || !info) {
    return (
      <div className="sa-page sa-narrow">
        <div className="sa-error" role="alert">
          <p>We couldn't load your self-review. Check your connection and try again.</p>
          <button type="button" className="sa-btn" onClick={retry}>Try again</button>
        </div>
      </div>
    );
  }
  if (total === 0) {
    return (
      <div className="sa-page sa-narrow">
        <Link to="/review" className="sa-back"><BackIcon /> My review</Link>
        <p className="sa-lede">You have no goals in this cycle yet, so there's nothing to review.</p>
      </div>
    );
  }

  const goal = step < total ? goals[step] : null;
  const current: GoalRating | null = goal
    ? ratings.find((r) => r.goalId === goal.id) || {
      goalId: goal.id, goalTitle: goal.title, rating: null, achieved: '', blockers: '',
      evidenceIds: (evidenceByGoal.get(goal.id) || []).map((e) => e.id),
    }
    : null;
  const update = (patch: Partial<GoalRating>) => {
    if (!current) return;
    const next = { ...current, ...patch };
    setRatings((list) => [...list.filter((r) => r.goalId !== next.goalId), next]);
  };
  const go = (next: number) => setParams({ step: String(next) });

  const saveAndGo = async (next: number | 'review') => {
    if (sent) {
      if (next === 'review') navigate('/review');
      else go(next);
      return;
    }
    // Make sure the goal on screen is saved even if nothing was touched, so its default evidence is kept.
    const toSave = current && !ratings.some((r) => r.goalId === current.goalId) ? [...ratings, current] : ratings;
    setBusy(true);
    setError('');
    try {
      await save(toSave, reflection);
      setRatings(toSave);
      if (next === 'review') navigate('/review');
      else go(next);
    } catch (err) {
      setError(errorText(err, "Your answers didn't save. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await save(ratings, reflection);
      await submit();
    } catch (err) {
      setError(errorText(err, "It didn't send. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  const unrated = goals.filter((g) => !ratings.find((r) => r.goalId === g.id)?.rating);
  const unexplained = goals.filter((g) => { const r = ratings.find((x) => x.goalId === g.id); return r?.rating && !r.achieved.trim(); });
  const ready = unrated.length === 0 && unexplained.length === 0 && Boolean(reflection.proudOf.trim());

  return (
    <div className="sa-page sa-self">
      <nav className="sa-self-nav" aria-label="Self-review steps">
        <Link to="/review" className="sa-back"><BackIcon /> My review</Link>
        <p className="sa-eyebrow">Self-review · {info.cycle} cycle{sent ? ' · sent' : ''}</p>
        <ol>
          {goals.map((g, i) => {
            const done = ratings.find((r) => r.goalId === g.id)?.rating;
            return (
              <li key={g.id}>
                <button type="button" aria-current={i === step ? 'step' : undefined} className={done ? 'is-done' : ''} onClick={() => saveAndGo(i)} disabled={busy}>
                  <span className="sa-mono">{i + 1}</span> {g.title}
                </button>
              </li>
            );
          })}
          <li><button type="button" aria-current={step === total ? 'step' : undefined} className={reflection.proudOf ? 'is-done' : ''} onClick={() => saveAndGo(total)} disabled={busy}>Reflection</button></li>
          <li><button type="button" aria-current={step === total + 1 ? 'step' : undefined} className={sent ? 'is-done' : ''} onClick={() => saveAndGo(total + 1)} disabled={busy}>Send</button></li>
        </ol>
      </nav>

      <div className="sa-card sa-self-body">
        {goal && current ? (
          <>
            <p className="sa-eyebrow">Goal {step + 1} of {total}</p>
            <h1 ref={headingRef} tabIndex={-1}>{goal.title}</h1>
            <dl className="sa-self-stats">
              <div><dt>Progress</dt><dd className="sa-mono">{goal.progressPct}%</dd></div>
              <div><dt>Tasks verified</dt><dd className="sa-mono">{goal.verifiedCount} / {goal.taskCount}</dd></div>
              {goal.keyResults[0] && <div><dt>{goal.keyResults[0].title}</dt><dd className="sa-mono">{keyResultValue(goal.keyResults[0])}</dd></div>}
            </dl>

            <fieldset className="sa-fieldset" disabled={sent}>
              <legend className="sa-label">Your rating</legend>
              <div className="sa-choices">
                {RATINGS.map((r) => (
                  <label key={r.value} className="sa-choice">
                    <input type="radio" name={`${ids}-rating`} checked={current.rating === r.value} onChange={() => update({ rating: r.value })} />
                    <span><span className="sa-choice-title">{r.label}</span><span className="sa-choice-sub">{r.help}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={`${ids}-ach`} className="sa-label">What did you achieve?</label>
              <textarea id={`${ids}-ach`} className="sa-input sa-textarea" rows={4} maxLength={4000} value={current.achieved} readOnly={sent} onChange={(e) => update({ achieved: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`${ids}-block`} className="sa-label">What got in the way? <span className="sa-optional">(optional)</span></label>
              <textarea id={`${ids}-block`} className="sa-input sa-textarea" rows={3} maxLength={4000} value={current.blockers} readOnly={sent} onChange={(e) => update({ blockers: e.target.value })} />
            </div>
            <fieldset className="sa-fieldset" disabled={sent}>
              <legend className="sa-label">Evidence to include</legend>
              {(evidenceByGoal.get(goal.id) || []).length === 0 ? (
                <p className="sa-help">No evidence on verified tasks for this goal yet. Add files to your tasks and they'll show here.</p>
              ) : (
                <div className="sa-checks">
                  {(evidenceByGoal.get(goal.id) || []).map((e) => (
                    <label key={e.id} className="sa-check">
                      <input
                        type="checkbox" checked={current.evidenceIds.includes(e.id)}
                        onChange={(ev) => update({ evidenceIds: ev.target.checked ? [...current.evidenceIds, e.id] : current.evidenceIds.filter((x) => x !== e.id) })}
                      />
                      <span>{e.name} <span className="sa-optional">· from “{e.task}”</span></span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          </>
        ) : step === total ? (
          <>
            <p className="sa-eyebrow">Reflection</p>
            <h1 ref={headingRef} tabIndex={-1}>Looking back on {info.cycle}</h1>
            {([
              ['proudOf', 'What are you most proud of?', false],
              ['differently', 'What would you do differently?', true],
              ['support', 'What support would help you next cycle?', true],
            ] as const).map(([key, label, optional]) => (
              <div key={key}>
                <label htmlFor={`${ids}-${key}`} className="sa-label">{label} {optional && <span className="sa-optional">(optional)</span>}</label>
                <textarea id={`${ids}-${key}`} className="sa-input sa-textarea" rows={4} maxLength={4000} value={reflection[key]} readOnly={sent} onChange={(e) => setReflection((r) => ({ ...r, [key]: e.target.value }))} />
              </div>
            ))}
          </>
        ) : (
          <>
            <p className="sa-eyebrow">Send</p>
            <h1 ref={headingRef} tabIndex={-1}>{sent ? `Sent to ${reviewer}` : `Send to ${reviewer}`}</h1>
            <ul className="sa-self-summary">
              {goals.map((g) => {
                const r = ratings.find((x) => x.goalId === g.id);
                return <li key={g.id}><span>{g.title}</span><span className={r?.rating ? 'sa-rated' : 'sa-rate-next'}>{r?.rating ? ratingLabel(r.rating) : 'Not rated'}</span></li>;
              })}
            </ul>
            {sent ? (
              <p className="sa-lede">You can't change it now. Talk to {reviewer} if something needs fixing.</p>
            ) : (
              <>
                {unrated.length > 0 && <p className="sa-tip">Rate every goal before sending. {unrated.length === 1 ? '1 goal is' : `${unrated.length} goals are`} still unrated.</p>}
                {unexplained.length > 0 && <p className="sa-tip">Say what you achieved on {unexplained.map((g) => `“${g.title}”`).join(', ')}.</p>}
                {!reflection.proudOf.trim() && <p className="sa-tip">Answer “What are you most proud of?” in the reflection.</p>}
                <p className="sa-lede">Once it's sent you can't change it. {reviewer === 'your team lead' ? 'Your team lead' : reviewer} gets a notification.</p>
              </>
            )}
          </>
        )}

        {error && <p className="sa-form-error" role="alert">{error}</p>}
        <footer className="sa-self-foot">
          {step > 0 ? <button type="button" className="sa-btn" onClick={() => saveAndGo(step - 1)} disabled={busy}>Back</button> : <span />}
          {step <= total ? (
            <button type="button" className="sa-btn is-primary" onClick={() => saveAndGo(step + 1)} disabled={busy}>
              {busy ? 'Saving…' : sent ? 'Next' : step === total ? 'Save and review' : 'Save and next'}
            </button>
          ) : sent ? (
            <Link to="/review" className="sa-btn is-primary">Done</Link>
          ) : (
            <button type="button" className="sa-btn is-primary" onClick={send} disabled={busy || !ready}>
              {busy ? 'Sending…' : 'Send self-review'}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
