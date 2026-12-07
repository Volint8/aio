import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { useLoad } from './leadApi';
import { cycleOf } from './leadModel';

type Quote = { id: string; text: string; author: string | null; createdAt: string };
type Client = { id: string; name: string; visibility: 'ORG_WIDE' | 'CREATOR_ONLY'; taskCount?: number; projectCount?: number; createdBy?: { name: string | null; email: string } };

const fetchQuotes = (orgId: string) => api.get<Quote[]>(`/orgs/${orgId}/quotes`).then((r) => (Array.isArray(r.data) ? r.data : []));
const fetchClients = (orgId: string) => api.get<Client[]>(`/orgs/${orgId}/clients`).then((r) => (Array.isArray(r.data) ? r.data : []));
const NO_QUOTES: Quote[] = [];
const NO_CLIENTS: Client[] = [];

/** The admin's settings: the quotes on everyone's dashboard, the organisation and its cycle, help, and clients. */
export default function AdminSettings() {
  const { org, today } = useStaff();
  const cycle = cycleOf(org, today);
  return (
    <>
      <div className="sa-settings-cols">
        <Quotes />
        <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <section className="sa-card sa-pad">
            <h2 className="sa-serif" style={{ margin: '0 0 10px', fontSize: 19 }}>Organisation</h2>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{org?.name}</p>
            <p style={{ margin: '12px 0 0', fontSize: 14 }}>Cycle: {cycle.line}</p>
            <Link to="/goals" className="sa-btn is-sm is-outline" style={{ marginTop: 10 }}>Change cycle</Link>
          </section>
          <section className="sa-card sa-pad">
            <h2 className="sa-serif" style={{ margin: '0 0 6px', fontSize: 19 }}>Help</h2>
            <p className="sa-hint" style={{ margin: '0 0 10px' }}>Questions about Apraizal? The support team usually replies within a working day.</p>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>hello@apraizal.net</p>
            <a href="mailto:hello@apraizal.net" className="sa-btn is-sm is-dark" style={{ marginTop: 12 }}>Email support</a>
          </section>
        </div>
      </div>
      <Clients />
    </>
  );
}

function Quotes() {
  const { org, toast } = useStaff();
  const quotes = useLoad(fetchQuotes, org?.id, NO_QUOTES);
  const [text, setText] = useState('');
  const [author, setAuthor] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError('Write the quote first.');
    if (!org || busy) return;
    setBusy('add');
    setError('');
    try {
      await api.post(`/orgs/${org.id}/quotes`, { text: text.trim(), author: author.trim() || undefined });
      setText('');
      setAuthor('');
      toast('Quote added. It now shows on everyone’s dashboard.');
      quotes.reload();
    } catch (err) {
      setError(errorText(err, 'The quote didn’t save. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (q: Quote) => {
    if (!org || busy) return;
    setBusy(q.id);
    try {
      await api.delete(`/orgs/${org.id}/quotes/${q.id}`);
      toast('Quote removed.');
      quotes.reload();
    } catch (err) {
      toast(errorText(err, 'The quote wasn’t removed. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="sa-card sa-pad">
      <h2 className="sa-serif" style={{ margin: '0 0 6px', fontSize: 19 }}>Quotes</h2>
      <p className="sa-hint" style={{ margin: '0 0 12px' }}>The newest quote shows on everyone’s dashboard. Add one each week to keep it fresh.</p>
      <form onSubmit={(e) => void add(e)}>
        <label className="sa-label is-caps" htmlFor="q-text">QUOTE OR ANNOUNCEMENT</label>
        <textarea id="q-text" rows={3} className="sa-input sa-textarea" value={text} onChange={(e) => { setText(e.target.value); setError(''); }} placeholder="Enter a quote or announcement…" />
        <label className="sa-label is-caps" htmlFor="q-author" style={{ marginTop: 12 }}>AUTHOR (OPTIONAL)</label>
        <input id="q-author" className="sa-input" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="e.g. CEO or Anonymous" />
        <button type="submit" className="sa-btn is-dark is-block" style={{ marginTop: 14 }} disabled={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add quote'}</button>
        {error && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{error}</p>}
      </form>
      <p className="sa-eyebrow" style={{ margin: '18px 0 6px' }}>ACTIVE QUOTES · {quotes.data.length}</p>
      {quotes.data.map((q) => (
        <div key={q.id} className="sa-list-row" style={{ alignItems: 'flex-start' }}>
          <p className="sa-grow" style={{ margin: 0, fontStyle: 'italic' }}>“{q.text}” {q.author && <span className="sa-hint" style={{ fontStyle: 'normal' }}>{q.author}</span>}</p>
          <button type="button" className="sa-btn is-xs" aria-label={`Remove quote: ${q.text}`} disabled={busy === q.id} onClick={() => void remove(q)}>Remove</button>
        </div>
      ))}
      {quotes.loaded && !quotes.data.length && <p className="sa-hint">No quotes yet.</p>}
    </section>
  );
}

function Clients() {
  const { org, toast } = useStaff();
  const clients = useLoad(fetchClients, org?.id, NO_CLIENTS);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(true);
  const [editing, setEditing] = useState<{ id: string; name: string; shared: boolean } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const run = async (key: string, call: () => Promise<unknown>, done: string, failed: string) => {
    if (!org || busy) return;
    setBusy(key);
    setError('');
    try {
      await call();
      toast(done);
      clients.reload();
      return true;
    } catch (err) {
      setError(errorText(err, failed));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Give the client a name.');
    const ok = await run('add', () => api.post(`/orgs/${org?.id}/clients`, { name: name.trim(), visibility: shared ? 'ORG_WIDE' : 'CREATOR_ONLY' }), 'Client added.', 'The client didn’t save. Try again.');
    if (ok) setName('');
  };

  const save = async () => {
    if (!editing || !editing.name.trim()) return setError('Give the client a name.');
    const ok = await run(editing.id, () => api.patch(`/orgs/${org?.id}/clients/${editing.id}`, { name: editing.name.trim(), visibility: editing.shared ? 'ORG_WIDE' : 'CREATOR_ONLY' }), 'Client saved.', 'The client didn’t save. Try again.');
    if (ok) setEditing(null);
  };

  return (
    <section className="sa-card sa-pad" style={{ marginTop: 18 }}>
      <h2 className="sa-serif" style={{ margin: '0 0 6px', fontSize: 19 }}>Clients</h2>
      <p className="sa-hint" style={{ margin: '0 0 12px' }}>The clients your organisation works for, so tasks can be grouped by client.</p>
      <form onSubmit={(e) => void add(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="visually-hidden" htmlFor="c-name">Client name</label>
        <input id="c-name" className="sa-input" style={{ flex: '1 1 240px' }} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Client name" />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Everyone can see it
        </label>
        <button type="submit" className="sa-btn is-sm is-dark" disabled={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add client'}</button>
      </form>
      {error && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{error}</p>}
      <div style={{ marginTop: 10 }}>
        {clients.data.map((c) => (
          <div key={c.id} className="sa-list-row">
            {editing?.id === c.id ? (
              <>
                <label className="visually-hidden" htmlFor={`c-${c.id}`}>Client name</label>
                <input id={`c-${c.id}`} className="sa-input sa-grow" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input type="checkbox" checked={editing.shared} onChange={(e) => setEditing({ ...editing, shared: e.target.checked })} /> Everyone can see it
                </label>
                <button type="button" className="sa-btn is-xs is-dark" disabled={busy === c.id} onClick={() => void save()}>Save</button>
                <button type="button" className="sa-btn is-xs" onClick={() => setEditing(null)}>Cancel</button>
              </>
            ) : confirm === c.id ? (
              <>
                <span className="sa-grow" style={{ fontWeight: 600, color: 'var(--danger)' }}>Delete {c.name}? Its tasks stay, without a client.</span>
                <button
                  type="button" className="sa-btn is-xs is-danger" disabled={busy === c.id}
                  onClick={() => void run(c.id, () => api.delete(`/orgs/${org?.id}/clients/${c.id}`), `${c.name} deleted.`, 'The client wasn’t deleted. Try again.').then(() => setConfirm(null))}
                >
                  Delete
                </button>
                <button type="button" className="sa-btn is-xs" onClick={() => setConfirm(null)}>Keep</button>
              </>
            ) : (
              <>
                <div className="sa-grow">
                  <p style={{ margin: 0, fontWeight: 600 }}>{c.name}</p>
                  <p className="sa-hint" style={{ margin: '2px 0 0' }}>
                    {[c.visibility === 'ORG_WIDE' ? 'Everyone can see it' : 'Only its creator', typeof c.taskCount === 'number' ? `${c.taskCount} ${c.taskCount === 1 ? 'task' : 'tasks'}` : ''].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button type="button" className="sa-btn is-xs is-outline" onClick={() => setEditing({ id: c.id, name: c.name, shared: c.visibility === 'ORG_WIDE' })}>Edit</button>
                <button type="button" className="sa-btn is-xs is-danger-outline" onClick={() => setConfirm(c.id)}>Delete</button>
              </>
            )}
          </div>
        ))}
        {clients.loaded && !clients.data.length && <p className="sa-hint" style={{ marginTop: 8 }}>No clients yet.</p>}
      </div>
    </section>
  );
}
