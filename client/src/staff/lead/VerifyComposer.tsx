import { useId, useState } from 'react';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import type { ServerTask } from '../taskModel';
import { returnTask, verifyTask } from './leadApi';

const KUDOS = ['Great work, thank you.', 'Clear evidence, thanks.', 'This really helped the team.'];

export type ComposeKind = 'verify' | 'return';

/**
 * Verify with an optional note of thanks, or return with the change needed. Both go to the owner; a return needs
 * a comment so they know what to change.
 */
export default function VerifyComposer({ task, ownerFirst, kind, onCancel, onDone, rows = 2 }: {
  task: ServerTask; ownerFirst: string; kind: ComposeKind; onCancel: () => void; onDone: () => Promise<unknown> | void; rows?: number;
}) {
  const { refreshTasks, toast } = useStaff();
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verify = kind === 'verify';

  const send = async () => {
    if (!verify && !text.trim()) {
      setError(`Add a comment so ${ownerFirst} knows what to change.`);
      return;
    }
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (verify) await verifyTask(task.id, text);
      else await returnTask(task.id, text);
      await refreshTasks();
      await onDone();
      toast(verify
        ? `Verified. It now counts towards ${ownerFirst}’s OKR and appraisal.`
        : `Returned to ${ownerFirst} with your comment. It moves back to In Progress for them.`);
    } catch (err) {
      setError(errorText(err, 'That didn’t save. Check your connection and try again.'));
      setBusy(false);
    }
  };

  return (
    <div className={`sa-composer${verify ? ' is-verify' : ' is-return'}`}>
      <label className="sa-label" htmlFor={id}>{verify ? `A note for ${ownerFirst} (optional)` : `What does ${ownerFirst} need to change?`}</label>
      <textarea
        id={id} rows={rows} className="sa-input sa-textarea" value={text} onChange={(e) => { setText(e.target.value); setError(''); }}
        placeholder={verify ? 'e.g. Clear evidence, thanks.' : 'e.g. Please attach the signed copy.'}
      />
      {verify && (
        <div className="sa-chip-row" style={{ marginTop: 8 }}>
          {KUDOS.map((k) => <button key={k} type="button" className="sa-chip" onClick={() => setText(k)}>{k}</button>)}
        </div>
      )}
      <div className="sa-composer-actions">
        <button type="button" className={`sa-btn is-sm ${verify ? 'is-ok' : 'is-danger-outline'}`} onClick={() => void send()} disabled={busy}>
          {busy ? 'Saving…' : verify ? 'Verify' : 'Return with comment'}
        </button>
        <button type="button" className="sa-btn is-sm" onClick={onCancel} disabled={busy}>Cancel</button>
        <span className="sa-hint">{verify ? `${ownerFirst} is notified. Verified work counts towards their OKRs and appraisal.` : `${ownerFirst} is notified and the task moves back to In Progress.`}</span>
      </div>
      {error && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{error}</p>}
    </div>
  );
}
