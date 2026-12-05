import { useId, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { dateLabel } from '../week';
import { commentOnKeyResult, type BoardKeyResult } from './leadApi';

/** The comments on a key result, and a box to add one. The owner and their lead are notified. */
export default function KrComments({ kr, onPosted, placeholder = 'e.g. Can we add a target date to this?', compact = false }: {
  kr: BoardKeyResult; onPosted: () => void; placeholder?: string; compact?: boolean;
}) {
  const { user } = useAuth();
  const { org, toast } = useStaff();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const post = async () => {
    if (!text.trim()) return setError('Write a comment first.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await commentOnKeyResult(org.id, kr.id, text);
      toast('Comment posted. They’ve been notified.');
      setText('');
      setOpen(false);
      onPosted();
    } catch (err) {
      setError(errorText(err, 'The comment didn’t post. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {kr.comments.map((c) => (
        <p key={c.id} className="sa-comment">
          <strong>{c.user?.id === user?.id ? 'You' : c.user?.name || c.user?.email || 'Someone'} · {dateLabel(c.createdAt.slice(0, 10))}:</strong> {c.text}
        </p>
      ))}
      {open ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <label htmlFor={id} className="visually-hidden">Comment</label>
          <input
            id={id} className="sa-input" style={{ flex: '1 1 260px' }} value={text} placeholder={placeholder} autoFocus
            onChange={(e) => { setText(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') void post(); }}
          />
          <button type="button" className="sa-btn is-sm is-dark" onClick={() => void post()} disabled={busy}>{busy ? 'Posting…' : 'Post comment'}</button>
          <button type="button" className="sa-btn is-sm" onClick={() => { setOpen(false); setText(''); setError(''); }} disabled={busy}>Cancel</button>
        </div>
      ) : (
        <button type="button" className="sa-btn is-sm" style={{ marginTop: compact ? 0 : 10 }} onClick={() => setOpen(true)}>Comment</button>
      )}
      {error && <p role="alert" className="sa-form-error" style={{ marginTop: 6 }}>{error}</p>}
    </>
  );
}
