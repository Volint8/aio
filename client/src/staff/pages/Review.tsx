import { Link } from 'react-router-dom';
import { useStaff } from '../staffContext';
import { firstNameOf } from '../format';
import { plural } from '../goalsModel';
import { shortDate } from '../taskDetailModel';
import { dateLabel } from '../week';
import { ratedCount, ratingLabel, useSelfReview } from '../reviewApi';

/** My review: this cycle's self-review (what's left to do), the last rating, and past reviews. */
export default function Review() {
  const { org } = useStaff();
  const { goals, info, state, retry } = useSelfReview(org?.id);

  if (state === 'loading') return <div className="sa-page sa-narrow"><p className="sa-loading" role="status">Loading your review…</p></div>;
  if (state === 'error' || !info) {
    return (
      <div className="sa-page sa-narrow">
        <div className="sa-error" role="alert">
          <p>We couldn't load your review. Check your connection and try again.</p>
          <button type="button" className="sa-btn" onClick={retry}>Try again</button>
        </div>
      </div>
    );
  }

  const review = info.review;
  const sent = review?.status === 'SUBMITTED';
  const rated = ratedCount(review, info.goalIds);
  const total = info.goalIds.length;
  const reflectionDone = Boolean(review?.reflection?.proudOf);
  const step = sent ? 3 : rated < total || total === 0 ? 0 : reflectionDone ? 2 : 1;
  const reviewer = info.reviewers.length === 1 ? info.reviewers[0].name : 'your team lead';
  const status = sent ? 'Sent' : review ? 'In progress' : 'Not started';
  const nextUnrated = goals.findIndex((g) => !review?.ratings.find((r) => r.goalId === g.id)?.rating);

  return (
    <div className="sa-page">
      <h1 className="sa-review-h1">My review</h1>
      <div className="sa-review-grid">
        <section className="sa-card sa-review-card" aria-labelledby="sr-title">
          <div className="sa-review-top">
            <div>
              <p className="sa-eyebrow">Self-review · {info.cycle} cycle</p>
              <h2 id="sr-title">{info.dueDate ? `Due ${dateLabel(info.dueDate.slice(0, 10))}${info.dueDate.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${info.dueDate.slice(0, 4)}` : ''}` : `${info.cycle} self-review`}</h2>
            </div>
            <span className={`sa-pill ${sent ? 'is-verified' : review ? 'is-submitted' : 'is-todo'}`}>{status}</span>
          </div>
          <ol className="sa-review-steps">
            {['Rate goals', 'Reflection', `Send to ${firstNameOf(reviewer) || 'manager'}`].map((label, i) => (
              <li key={label} className={i < step ? 'is-done' : i === step ? 'is-current' : ''} aria-current={i === step ? 'step' : undefined}>
                <span className="sa-mono">{i + 1}</span> {label}
              </li>
            ))}
          </ol>

          {total === 0 ? (
            <p className="sa-lede">You have no goals in this cycle yet, so there's nothing to review. Your team lead sets goals with you.</p>
          ) : sent ? (
            <p className="sa-lede">Sent to {reviewer} on {review?.submittedAt ? shortDate(review.submittedAt) : '—'}. They'll use it for your review conversation.</p>
          ) : (
            <p className="sa-lede">Rate yourself on each goal and point to your evidence. {reviewer === 'your team lead' ? 'Your team lead sees' : `${reviewer} sees`} it once you send it.</p>
          )}

          {total > 0 && (
            <>
              <h3 className="sa-review-sub">Goals <span className="sa-mono">{rated} of {total} rated</span></h3>
              <ul className="sa-review-goals">
                {goals.map((goal, index) => {
                  const r = review?.ratings.find((x) => x.goalId === goal.id);
                  return (
                    <li key={goal.id}>
                      <Link to={`/review/self?step=${index}`} className="sa-review-goal">
                        <span>
                          <span className="sa-review-goal-title">{goal.title}</span>
                          <span className="sa-review-goal-sub sa-mono">{plural(goal.evidenceCount, 'evidence file')} · {goal.progressPct}%</span>
                        </span>
                        <span className={r?.rating ? 'sa-rated' : 'sa-rate-next'}>
                          {r?.rating ? ratingLabel(r.rating) : sent ? 'Not rated' : index === nextUnrated ? 'Rate next →' : 'Rate →'}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link to={`/review/self?step=${sent ? 0 : nextUnrated >= 0 ? nextUnrated : reflectionDone ? total + 1 : total}`} className="sa-btn is-primary sa-review-cta">
                {sent ? 'View my self-review' : review ? 'Continue self-review' : 'Start self-review'}
              </Link>
            </>
          )}
        </section>

        <div className="sa-review-side">
          {info.lastRating && (
            <section className="sa-card sa-last-rating" aria-labelledby="last-rating">
              <p id="last-rating" className="sa-eyebrow">Last rating</p>
              <p className="sa-last-rating-value">{info.lastRating.ratingLabel}</p>
              <p className="sa-help">{info.lastRating.cycle}{info.lastRating.reviewedBy ? ` · reviewed by ${info.lastRating.reviewedBy}` : ''}</p>
            </section>
          )}
          <section aria-labelledby="past-reviews">
            <h2 id="past-reviews" className="sa-review-past-h">Past reviews</h2>
            {info.pastAppraisals.length === 0 && info.pastSelfReviews.length === 0 ? (
              <p className="sa-empty-line">Your past reviews will show here.</p>
            ) : (
              <ul className="sa-past">
                {info.pastAppraisals.map((a) => (
                  <li key={a.id}>
                    <span className="sa-past-title">{a.cycle}</span>
                    <span className="sa-help">{a.ratingLabel ? `${a.ratingLabel} · ` : ''}{a.reviewedBy ? `Reviewed by ${a.reviewedBy}` : 'Manager report'}</span>
                  </li>
                ))}
                {info.pastSelfReviews.map((s) => (
                  <li key={s.id}>
                    <span className="sa-past-title">{s.cycle} self-review</span>
                    <span className="sa-help">Sent {shortDate(s.submittedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
