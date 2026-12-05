import { useState } from 'react';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { sendAlert } from './leadApi';
import { ALERT_PRESETS, type AlertRequest } from './leadText';

/** "Send alert": a short nudge that appears in their notifications (and on their phone, if they turned push on). */
export default function AlertModal({ request: fixed, choices, onClose }: {
  request?: AlertRequest;
  /** Who it could go to, for an admin picking: everyone, a team or a person. The first is chosen to start with. */
  choices?: AlertRequest[];
  onClose: () => void;
}) {
  const { org, toast } = useStaff();
  const [choice, setChoice] = useState(0);
  const request = fixed || choices?.[choice] || { toName: 'nobody', targets: [] };
  const [text, setText] = useState(request.text || ALERT_PRESETS[1].text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!text.trim()) {
      setError('Write a short message first.');
      return;
    }
    if (!org || busy || !request.targets.length) return;
    setBusy(true);
    setError('');
    try {
      for (const target of request.targets) await sendAlert(org.id, target, text, request.link);
      toast(`Alert sent to ${request.toName}. It appears in their notifications.`);
      onClose();
    } catch (err) {
      setError(errorText(err, 'The alert didn’t send. Check your connection and try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Send alert" busy={busy} onClose={onClose} width={560}
      intro={fixed ? <>To: <strong>{request.toName}</strong>. A short nudge that appears in their notifications.</> : 'A short nudge that appears in their notifications.'}
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void send()} disabled={busy}>{busy ? 'Sending…' : 'Send alert'}</button>
        </>
      )}
    >
      {!fixed && choices && (
        <div>
          <label className="sa-label" htmlFor="alert-to">Send to</label>
          <select id="alert-to" className="sa-select" style={{ width: '100%' }} value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
            {choices.map((c, i) => <option key={c.toName + i} value={i}>{c.toName}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="sa-label" htmlFor="alert-text">Message</label>
        <textarea id="alert-text" rows={3} className="sa-input sa-textarea" value={text} onChange={(e) => { setText(e.target.value); setError(''); }} />
        <div className="sa-chip-row" style={{ marginTop: 8 }}>
          {ALERT_PRESETS.map((p) => (
            <button key={p.label} type="button" className="sa-chip" onClick={() => setText(p.text)}>{p.label}</button>
          ))}
        </div>
        <p className="sa-hint" style={{ marginTop: 8 }}>Keep it kind and specific. They can reply in the task’s comments.</p>
      </div>
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}
