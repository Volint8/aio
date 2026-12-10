import { useState } from 'react';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { dateLabel } from '../week';
import { signOffAppraisal, type SignedAppraisal } from './leadApi';
import type { Draft } from './leadModel';
import { printAppraisal } from './leadText';

/**
 * An appraisal: worked out from verified work, OKRs and the self-review. The admin reads it and signs it off; the
 * person is notified and can read it on their Self-review page. Signed appraisals can't be changed.
 */
export default function AppraisalModal({ draft, subject, cycle, cycleLine, signed, onClose, onSigned }: {
  draft: Draft; subject: { type: 'INDIVIDUAL' | 'TEAM'; id: string }; cycle: string; cycleLine: string; signed: SignedAppraisal | null;
  onClose: () => void; onSigned: () => void;
}) {
  const { org, toast } = useStaff();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sign = async () => {
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await signOffAppraisal(org.id, {
        subjectType: subject.type, subjectId: subject.id, cycle, summary: draft.narrative,
        metrics: draft.metrics, verifiedTasks: draft.verifiedTasks, okrProgress: draft.okrProgress,
      });
      toast(subject.type === 'INDIVIDUAL' ? `Signed off. ${draft.name.split(' ')[0]} has been notified.` : 'Team appraisal signed off.');
      onSigned();
      onClose();
    } catch (err) {
      setError(errorText(err, 'It didn’t sign off. Try again.'));
      setBusy(false);
    }
  };

  const print = () => {
    if (!printAppraisal(draft, cycle, org?.name || '', signed)) setError('Your browser blocked the new window. Allow pop-ups for this site and try again.');
  };

  return (
    <Dialog
      title={draft.name} busy={busy} onClose={onClose} width={820}
      badge={(
        <>
          <span className={`sa-ap-stamp${signed ? ' is-official' : ''}`}>{signed ? 'OFFICIAL RECORD' : 'DRAFT'}</span>
          <span className="sa-ap-tag">{draft.tag}</span>
        </>
      )}
      intro={`Cycle: ${cycleLine} · ${draft.kind}`}
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={print} disabled={busy}>Download PDF</button>
          {signed ? (
            <button type="button" className="sa-btn is-dark" onClick={onClose}>Close</button>
          ) : (
            <button type="button" className="sa-btn is-accent" onClick={() => void sign()} disabled={busy}>{busy ? 'Signing…' : draft.thin ? 'Sign off anyway' : 'Sign off'}</button>
          )}
        </>
      )}
    >
      {draft.thin && !signed && <div className="sa-note is-wait"><strong>Not enough evidence for a fair score yet.</strong> {draft.thinText}</div>}
      <div className="sa-metrics">
        {(signed?.scoreBreakdown?.metrics || draft.metrics).map((m) => (
          <div key={m.label} className="sa-metric"><div>{m.value}</div><div>{m.label}</div></div>
        ))}
      </div>
      <div>
        <p className="sa-eyebrow">SUMMARY · DRAFTED BY APRAIZAL FROM VERIFIED RECORDS</p>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--text-2)' }}>{signed?.summary || draft.narrative}</p>
      </div>
      {draft.list.length > 0 && (
        <div>
          <p className="sa-eyebrow">{draft.listTitle}</p>
          {draft.list.map((l) => <p key={l} style={{ margin: 0, padding: '6px 0', borderTop: '1px solid var(--rule)', fontSize: 14 }}>{l}</p>)}
        </div>
      )}
      {draft.selfText && (
        <div style={{ background: 'var(--soft)', borderRadius: 8, padding: '12px 14px' }}>
          <p className="sa-eyebrow">FROM THEIR SELF-REVIEW</p>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, fontStyle: 'italic' }}>“{draft.selfText}”</p>
        </div>
      )}
      <p className="sa-hint">
        {signed
          ? `Signed off by ${signed.createdByUser?.name || signed.createdByUser?.email || 'an admin'} on ${dateLabel(signed.createdAt.slice(0, 10))}. It’s now part of the official record${subject.type === 'INDIVIDUAL' ? ', and the person can see it' : ''}.`
          : subject.type === 'INDIVIDUAL'
            ? `Signing off makes this the official record and shares it with ${draft.name.split(' ')[0]}. A person, not Apraizal, makes any promotion or pay decision.`
            : 'Signing off records the team’s result for this cycle. Sign individual appraisals first for the fullest picture.'}
      </p>
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}
