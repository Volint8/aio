import { useState } from 'react';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import KrComments from './KrComments';
import { createObjective, saveCycle, type BoardKeyResult } from './leadApi';
import { useLeadData } from './useLeadData';

const ownerOf = (k: BoardKeyResult) => k.assignee?.name || k.assignee?.email || 'No owner';
const pct = (n: number) => Math.min(100, Math.max(0, n));

/** The admin's OKRs: the review cycle, organisation objectives with the key results under them, and the ones linked to none. */
export default function AdminOkrs() {
  const { org, refreshOrg, toast } = useStaff();
  const { cycle, board } = useLeadData();
  const [editing, setEditing] = useState(false);
  const [dates, setDates] = useState({ start: cycle.start, end: cycle.end, review: cycle.reviewDue || '' });
  const [cycleError, setCycleError] = useState('');
  const [saving, setSaving] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  const objectives = board.data.objectives.filter((o) => o.isOrgObjective);
  const orphans = board.data.objectives.filter((o) => !o.isOrgObjective).flatMap((o) => o.keyResults);

  const openCycle = () => {
    setDates({ start: cycle.start, end: cycle.end, review: cycle.reviewDue || '' });
    setCycleError('');
    setEditing((v) => !v);
  };

  const save = async () => {
    if (!dates.start || !dates.end) return setCycleError('Choose a start and an end date.');
    if (dates.end <= dates.start) return setCycleError('The cycle has to end after it starts.');
    if (dates.review && (dates.review < dates.start)) return setCycleError('Self-reviews can’t be due before the cycle starts.');
    if (!org || saving) return;
    setSaving(true);
    setCycleError('');
    try {
      await saveCycle(org.id, { cycleStart: dates.start, cycleEnd: dates.end, reviewDue: dates.review || null });
      await refreshOrg();
      board.reload();
      setEditing(false);
      toast('Cycle saved. Everyone has been told the new dates.');
    } catch (err) {
      setCycleError(errorText(err, 'The cycle didn’t save. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="sa-head-row is-end">
        <div>
          <h1 className="sa-serif sa-page-title">Objectives · {cycle.label}</h1>
          <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>Organisation objectives at the top. Every team and personal key result should support one of them.</p>
        </div>
        <div className="sa-head-action">
          <button type="button" className="sa-btn is-accent" onClick={() => setNewOpen(true)}>+ New objective</button>
          <p className="sa-hint">Team leads link their key results to it.</p>
        </div>
      </div>

      <section className="sa-card sa-pad" style={{ marginTop: 18 }}>
        <div className="sa-head-row" style={{ alignItems: 'center' }}>
          <div>
            <h2 className="sa-serif" style={{ margin: 0, fontSize: 18 }}>Cycle</h2>
            <p style={{ margin: '2px 0 0', fontSize: 14 }}>{cycle.line}{cycle.isSet ? '' : ' (the calendar year, until you set dates)'}</p>
          </div>
          <button type="button" className="sa-btn is-sm is-outline" onClick={openCycle} aria-expanded={editing}>{editing ? 'Close' : 'Edit cycle'}</button>
        </div>
        {editing && (
          <>
            <div className="sa-cycle-fields">
              <label>Starts<input type="date" className="sa-input" value={dates.start} onChange={(e) => setDates({ ...dates, start: e.target.value })} /></label>
              <label>Ends<input type="date" className="sa-input" value={dates.end} onChange={(e) => setDates({ ...dates, end: e.target.value })} /></label>
              <label>Self-reviews due<input type="date" className="sa-input" value={dates.review} onChange={(e) => setDates({ ...dates, review: e.target.value })} /></label>
            </div>
            <div className="sa-composer-actions">
              <button type="button" className="sa-btn is-sm is-dark" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save cycle'}</button>
              <span className="sa-hint">Deadlines, reminders and appraisals all follow these dates.</span>
            </div>
            {cycleError && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{cycleError}</p>}
          </>
        )}
      </section>

      {!board.loaded && <p className="sa-loading" role="status" style={{ marginTop: 18 }}>Loading objectives…</p>}
      {board.failed && (
        <div className="sa-card sa-pad" role="alert" style={{ marginTop: 18 }}>
          <p style={{ margin: '0 0 12px' }}>We couldn’t load the objectives. Check your connection and try again.</p>
          <button type="button" className="sa-btn is-sm" onClick={board.reload}>Try again</button>
        </div>
      )}

      {objectives.map((o) => (
        <section key={o.id} className="sa-card sa-objective" aria-labelledby={`obj-${o.id}`}>
          <div className="sa-kr-card-top">
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <p className="sa-eyebrow" style={{ color: 'var(--accent)' }}>ORGANISATION OBJECTIVE</p>
              <h2 id={`obj-${o.id}`} className="sa-serif" style={{ margin: '4px 0 0', fontSize: 21 }}>{o.title}</h2>
              {o.description && <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--text-2)' }}>{o.description}</p>}
            </div>
            <span className="sa-okr-pct">{o.progressPct}%</span>
          </div>
          <div className="sa-bar" role="progressbar" aria-label={`${o.title} progress`} aria-valuenow={o.progressPct} aria-valuemin={0} aria-valuemax={100} style={{ marginTop: 12 }}>
            <span style={{ width: `${pct(o.progressPct)}%` }} />
          </div>
          <p className="sa-eyebrow" style={{ margin: '16px 0 6px' }}>KEY RESULTS SUPPORTING IT · {o.keyResults.length}</p>
          {o.keyResults.map((k) => (
            <div key={k.id} className="sa-objective-kr">
              <div className="sa-kr-card-top" style={{ alignItems: 'center' }}>
                <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                  <p style={{ fontSize: 14, fontWeight: 600 }}>{k.title}</p>
                  <p className="sa-hint" style={{ marginTop: 2 }}>
                    {[k.teamNames[0], ownerOf(k), k.objective && k.objective !== o.title ? `“${k.objective}”` : '', `${k.verifiedCount} of ${k.taskCount} linked tasks verified`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="sa-mono" style={{ fontSize: 14, fontWeight: 600 }}>{k.progressPct}%</span>
              </div>
              <KrComments kr={k} onPosted={board.reload} placeholder="Your comment goes to the owner and their team lead" />
            </div>
          ))}
          {!o.keyResults.length && <p className="sa-hint" style={{ margin: 0 }}>No key results support this yet. Team leads can link theirs when they set OKRs.</p>}
        </section>
      ))}
      {board.loaded && !board.failed && !objectives.length && (
        <div className="sa-card sa-pad" style={{ marginTop: 18 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>No organisation objectives yet</p>
          <p className="sa-hint" style={{ marginTop: 4 }}>Add two or three for this cycle. Team leads then link their team’s key results to them.</p>
        </div>
      )}

      {orphans.length > 0 && (
        <section className="sa-card sa-pad" style={{ marginTop: 18, borderColor: '#E9C979' }}>
          <h2 className="sa-serif" style={{ margin: 0, fontSize: 18 }}>Not linked to an organisation objective</h2>
          <p className="sa-hint" style={{ margin: '4px 0 8px' }}>These still count for the person, but don’t show up in the organisation’s progress. Personal development goals often sit here on purpose.</p>
          {orphans.map((k) => (
            <p key={k.id} style={{ margin: 0, padding: '8px 0', borderTop: '1px solid var(--rule)', fontSize: 14 }}>
              <strong>{k.title}</strong> <span className="sa-hint">· {ownerOf(k)} · {k.progressPct}%</span>
            </p>
          ))}
        </section>
      )}

      {newOpen && <ObjectiveModal start={cycle.start} end={cycle.end} onClose={() => setNewOpen(false)} onSaved={board.reload} />}
    </>
  );
}

function ObjectiveModal({ start, end, onClose, onSaved }: { start: string; end: string; onClose: () => void; onSaved: () => void }) {
  const { org, toast } = useStaff();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) return setError('Add the objective.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await createObjective(org.id, { title: title.trim(), description: description.trim(), periodStart: start, periodEnd: end });
      toast('Objective added. Team leads can link their key results to it now.');
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err, 'The objective didn’t save. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="New organisation objective" busy={busy} onClose={onClose}
      intro="What should be true for the whole organisation by the end of the cycle?"
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Add objective'}</button>
        </>
      )}
    >
      <div>
        <label className="sa-label" htmlFor="obj-title">Objective *</label>
        <input id="obj-title" className="sa-input" value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} placeholder="e.g. Every client feels looked after" />
      </div>
      <div>
        <label className="sa-label" htmlFor="obj-desc">Why it matters (optional)</label>
        <textarea id="obj-desc" rows={3} className="sa-input sa-textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One or two sentences team leads can point to." />
        <p className="sa-hint" style={{ marginTop: 6 }}>It runs for this cycle. Team leads link their key results to it.</p>
      </div>
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}
