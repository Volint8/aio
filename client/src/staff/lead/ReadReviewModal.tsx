import Dialog from '../components/Dialog';
import { ratingLabel } from '../reviewApi';
import type { Person } from './leadModel';
import type { SubmittedReview } from './useLeadData';

const ratingText = (r: string | null) => ratingLabel(r) || 'Not rated';

/** A sent self-review, read-only and in their own words: each objective with their self-rating and note, then their reflection. */
export default function ReadReviewModal({ person, review, onClose }: { person: Person; review: SubmittedReview | undefined; onClose: () => void }) {
  const reflection = [
    ['What I’m proudest of', review?.reflection?.proudOf],
    ['What I’d do differently', review?.reflection?.differently],
    ['Support I’d like', review?.reflection?.support],
  ].filter((r): r is [string, string] => Boolean(r[1]?.trim()));
  const rowStyle = { padding: '12px 0', borderBottom: '1px solid var(--rule)' };
  const noteStyle = { margin: '6px 0 0', fontSize: 14, lineHeight: 1.55, color: 'var(--text-2)', whiteSpace: 'pre-line' as const };
  return (
    <Dialog
      title={`${person.first}’s self-review`} onClose={onClose} width={720}
      intro={`${review?.cycle || ''} cycle · in their own words`}
      footer={<button type="button" className="sa-btn" onClick={onClose}>Close</button>}
    >
      {!review && <p className="sa-hint">The self-review couldn’t be loaded. Try again in a moment.</p>}
      <div>
        {(review?.ratings || []).map((r) => {
          const note = [r.achieved?.trim(), r.blockers?.trim() ? `What got in the way: ${r.blockers.trim()}` : ''].filter(Boolean).join('\n\n');
          return (
            <div key={r.goalId} style={rowStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{r.goalTitle || 'Objective'}</p>
                <span className="sa-mono" style={{ fontSize: 12, fontWeight: 600 }}>Self-rating: {ratingText(r.rating)}</span>
              </div>
              <p style={noteStyle}>{note || 'No comments written.'}</p>
            </div>
          );
        })}
        {reflection.map(([label, text]) => (
          <div key={label} style={rowStyle}>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{label}</p>
            <p style={noteStyle}>{text}</p>
          </div>
        ))}
      </div>
      <p className="sa-hint" style={{ margin: '12px 0 0' }}>Their appraisal is drafted automatically from this and their verified work. The admin signs it off.</p>
    </Dialog>
  );
}
