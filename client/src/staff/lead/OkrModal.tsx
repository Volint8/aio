import { useState } from 'react';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { createKeyResult, type BoardObjective } from './leadApi';
import type { Person } from './leadModel';
import { suggestKeyResults } from './leadText';

/** "Set an OKR for …": an objective, a measurable key result, the organisation objective it supports, and a starting point. */
export default function OkrModal({ person, objectives, onClose, onSaved }: {
  person: Person; objectives: BoardObjective[]; onClose: () => void; onSaved: () => void;
}) {
  const { org, toast } = useStaff();
  const parents = objectives.filter((o) => o.isOrgObjective);
  const [objective, setObjective] = useState('');
  const [keyResult, setKeyResult] = useState('');
  const [parent, setParent] = useState(parents[0]?.id || '');
  const [baseline, setBaseline] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!objective.trim()) return setError('Add an objective.');
    if (!keyResult.trim()) return setError('Add a key result so progress can be measured.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await createKeyResult(org.id, { okrId: parent || null, objective, title: keyResult, baseline, assignedUserId: person.id });
      toast(`OKR saved. ${person.first} has been notified and can link tasks to it now.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err, 'The OKR didn’t save. Check your connection and try again.'));
      setBusy(false);
    }
  };

  const options = [...parents.map((o) => ({ id: o.id, label: o.title })), { id: '', label: 'None (personal development)' }];

  return (
    <Dialog
      title={`Set an OKR for ${person.name}`} busy={busy} onClose={onClose}
      intro="An objective says what matters. The key result says how you’ll both know it happened."
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save and notify'}</button>
        </>
      )}
    >
      <div>
        <label className="sa-label" htmlFor="okr-obj">Objective *</label>
        <input id="okr-obj" className="sa-input" value={objective} onChange={(e) => { setObjective(e.target.value); setError(''); }} placeholder="e.g. Make every new client feel looked after" />
        <p className="sa-hint" style={{ marginTop: 6 }}>Short and inspiring. What should be true by the end of the cycle?</p>
      </div>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
          <label className="sa-label" htmlFor="okr-kr" style={{ margin: 0 }}>Key result *</label>
          <button type="button" className="sa-link" style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 5 }} onClick={() => setSuggestions(suggestKeyResults(objective))}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
            Suggest key results
          </button>
        </div>
        <input id="okr-kr" className="sa-input" value={keyResult} onChange={(e) => { setKeyResult(e.target.value); setError(''); }} placeholder="e.g. Onboard every new client within 5 days" />
        {suggestions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            {suggestions.map((s) => (
              <button key={s} type="button" className="sa-kr-opt" onClick={() => { setKeyResult(s); setSuggestions([]); }}><span>{s}</span></button>
            ))}
          </div>
        )}
        <p className="sa-hint" style={{ marginTop: 6 }}>Make it measurable: a number, a date or a clear yes or no. Pick a suggestion to edit it.</p>
      </div>
      <div>
        <p className="sa-label">Supports which organisation objective?</p>
        <div role="radiogroup" aria-label="Organisation objective" className="sa-chip-row">
          {options.map((o) => (
            <button key={o.id || 'none'} type="button" role="radio" aria-checked={parent === o.id} className="sa-chip" onClick={() => setParent(o.id)}>{o.label}</button>
          ))}
        </div>
        <p className="sa-hint" style={{ marginTop: 6 }}>
          {parents.length ? 'Linking it lets the admin see how this goal moves the whole organisation.' : 'Your admin hasn’t set organisation objectives yet, so this one stands alone.'}
        </p>
      </div>
      <div>
        <label className="sa-label" htmlFor="okr-base">Where it stands now</label>
        <input id="okr-base" className="sa-input" value={baseline} onChange={(e) => setBaseline(e.target.value)} placeholder="e.g. Takes 9 days today" />
        <p className="sa-hint" style={{ marginTop: 6 }}>A starting point makes progress check-ins fair.</p>
      </div>
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}
