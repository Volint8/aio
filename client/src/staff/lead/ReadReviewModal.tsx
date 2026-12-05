import Dialog from '../components/Dialog';
import { ratingLabel } from '../reviewApi';
import type { Person } from './leadModel';
import type { SubmittedReview } from './useLeadData';

const ratingText = (r: string | null) => ratingLabel(r) || 'Not rated';

/** A sent self-review, read-only: each goal with their rating and words, then their reflection. */
export default function ReadReviewModal({ person, review, onClose }: { person: Person; review: SubmittedReview | undefined; onClose: () => void }) {
  const reflection = [
    ['What I’m proudest of', review?.reflection?.proudOf],
    ['What I’d do differently', review?.reflection?.differently],
    ['Support I’d like', review?.reflection?.support],
  ].filter((r): r is [string, string] => Boolean(r[1]?.trim()));
  return (
    <Dialog
      title={`${person.name}’s self-review`} onClose={onClose} width={640}
      intro={`Cycle ${review?.cycle || ''}. Read-only. It feeds into ${person.first}’s appraisal.`}
      footer={<button type="button" className="sa-btn is-accent" onClick={onClose}>Close</button>}
    >
      {!review && <p className="sa-hint">The self-review couldn’t be loaded. Try again in a moment.</p>}
      {(review?.ratings || []).map((r) => (
        <div key={r.goalId} className="sa-card sa-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <p style={{ margin: 0, fontWeight: 700 }}>{r.goalTitle || 'Goal'}</p>
            <span className="sa-badge">{ratingText(r.rating)}</span>
          </div>
          {r.achieved?.trim() && <p style={{ margin: '8px 0 0', fontSize: 14, whiteSpace: 'pre-wrap' }}>{r.achieved}</p>}
          {r.blockers?.trim() && <p className="sa-hint" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>What got in the way: {r.blockers}</p>}
        </div>
      ))}
      {reflection.map(([label, text]) => (
        <div key={label}>
          <p className="sa-label">{label}</p>
          <p style={{ margin: 0, fontSize: 14, whiteSpace: 'pre-wrap' }}>{text}</p>
        </div>
      ))}
    </Dialog>
  );
}
