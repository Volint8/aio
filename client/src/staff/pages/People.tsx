import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import api from '../../services/api';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { dateLabel } from '../week';
import { fetchSeatCap, fetchTeams, useLoad, type Team } from '../lead/leadApi';
import { peopleOf, type Person } from '../lead/leadModel';

type Role = 'MEMBER' | 'TEAM_LEAD' | 'ADMIN';
const ROLES: Array<[Role, string]> = [['MEMBER', 'Team member'], ['TEAM_LEAD', 'Team lead'], ['ADMIN', 'Admin']];
const roleName = (r: string) => ROLES.find(([v]) => v === r.toUpperCase())?.[1] || r;

type Invite = { id: string; email: string; name?: string | null; role: string; status: string; expiresAt: string; teams?: Array<{ id: string; name: string }>; team?: string | null };
type BulkResult = { successCount?: number; skippedCount?: number; errors?: Array<{ row: number; email: string; error: string }> };

const fetchInvites = (orgId: string) => api.get<Invite[]>(`/orgs/${orgId}/invites`).then((r) => (Array.isArray(r.data) ? r.data : []));
const NO_INVITES: Invite[] = [];
const NO_TEAMS: Team[] = [];

/** People (admin): everyone in the organisation and their role, invitations, and bringing someone back. */
export default function People() {
  const { user } = useAuth();
  const { role, org, refreshOrg, toast } = useStaff();
  const admin = role === 'admin';
  const invites = useLoad(admin ? fetchInvites : null, org?.id, NO_INVITES);
  const teams = useLoad(admin ? fetchTeams : null, org?.id, NO_TEAMS);
  const seatCap = useLoad(admin ? fetchSeatCap : null, org?.id, 0);
  const [inviting, setInviting] = useState<'one' | 'bulk' | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  if (!admin) return <Navigate to="/home" replace />;
  const people = peopleOf(org).sort((a, b) => a.name.localeCompare(b.name));
  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => `${p.name} ${p.email} ${p.teamNames.join(' ')}`.toLowerCase().includes(q)) : people;
  const pending = invites.data.filter((i) => i.status === 'PENDING');
  // Invites hold a seat until they're accepted or expire, so a full plan can't take more of either.
  const waiting = pending.filter((i) => new Date(i.expiresAt).getTime() > Date.now()).length;
  const full = seatCap.loaded && seatCap.data > 0 && people.length + waiting >= seatCap.data;

  const changeRole = async (p: Person, next: Role) => {
    if (!org || busy || next === p.role) return;
    setBusy(p.id);
    try {
      await api.patch(`/orgs/${org.id}/members/${p.memberId}/role`, { role: next });
      await refreshOrg();
      toast(`${p.name} is now ${roleName(next).toLowerCase() === 'admin' ? 'an admin' : `a ${roleName(next).toLowerCase()}`}.`);
    } catch (err) {
      toast(errorText(err, 'The role didn’t change. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const inviteAction = async (inv: Invite, action: 'resend' | 'delete') => {
    if (!org || busy) return;
    setBusy(inv.id);
    try {
      if (action === 'resend') await api.post(`/orgs/${org.id}/invites/${inv.id}/resend`);
      else await api.delete(`/orgs/${org.id}/invites/${inv.id}`);
      toast(action === 'resend' ? `Invitation sent again to ${inv.email}.` : `Invitation for ${inv.email} withdrawn.`);
      invites.reload();
    } catch (err) {
      toast(errorText(err, action === 'resend' ? 'It didn’t resend. Try again.' : 'It wasn’t withdrawn. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="sa-head-row is-end">
        <div>
          <h1 className="sa-serif sa-page-title">People</h1>
          <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>Everyone in {org?.name || 'your organisation'}, their role and their teams. Invite people here, then add them to teams.</p>
        </div>
        <div className="sa-head-action" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="sa-btn is-outline" disabled={full} onClick={() => setInviting('bulk')}>Invite from a spreadsheet</button>
          <button type="button" className="sa-btn is-accent" disabled={full} onClick={() => setInviting('one')}>+ Invite someone</button>
        </div>
      </div>

      {full && (
        <section className="sa-over-alert" role="alert" aria-labelledby="full-h">
          <div style={{ flex: '1 1 320px' }}>
            <h2 id="full-h">{people.length > seatCap.data ? 'You’re past your plan’s limit' : 'Your plan is full'}</h2>
            <p>
              {people.length} {people.length === 1 ? 'person' : 'people'}{waiting ? ` and ${waiting} ${waiting === 1 ? 'invite' : 'invites'} waiting` : ''} on {seatCap.data.toLocaleString()} seats.
              {' '}Upgrade to invite more people.{waiting ? ' Withdrawing an invite frees its seat.' : ''}
            </p>
          </div>
          <Link to="/subscription" className="sa-btn is-danger">See plans</Link>
        </section>
      )}

      {pending.length > 0 && (
        <section style={{ marginTop: 22 }}>
          <h2 className="sa-serif sa-section-title" style={{ fontSize: 20 }}>Waiting to join <span className="sa-mono" style={{ fontSize: 15, color: 'var(--wait)' }}>{pending.length}</span></h2>
          <div className="sa-card" style={{ marginTop: 10, padding: '4px 20px' }}>
            {pending.map((i) => (
              <div key={i.id} className="sa-list-row">
                <div className="sa-grow">
                  <p style={{ margin: 0, fontWeight: 600 }}>{i.name || i.email}</p>
                  <p className="sa-hint" style={{ margin: '2px 0 0' }}>
                    {[i.name ? i.email : '', roleName(i.role), (i.teams || []).map((t) => t.name).join(', ') || i.team || '', `invite expires ${dateLabel(i.expiresAt.slice(0, 10))}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button type="button" className="sa-btn is-xs is-outline" disabled={busy === i.id} onClick={() => void inviteAction(i, 'resend')}>Resend</button>
                <button type="button" className="sa-btn is-xs is-danger-outline" disabled={busy === i.id} onClick={() => void inviteAction(i, 'delete')}>Withdraw</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section style={{ marginTop: 22 }}>
        <div className="sa-head-row" style={{ alignItems: 'center' }}>
          <h2 className="sa-serif sa-section-title" style={{ fontSize: 20 }}>Everyone <span className="sa-mono" style={{ fontSize: 15, color: 'var(--muted)' }}>{people.length}</span></h2>
          <input type="search" className="sa-input" style={{ maxWidth: 280 }} aria-label="Search people" placeholder="Search name, email or team…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="sa-card" style={{ marginTop: 10, padding: '4px 20px' }}>
          {shown.map((p) => {
            const self = p.id === user?.id;
            return (
              <div key={p.id} className="sa-list-row">
                <span className="sa-initials" aria-hidden>{p.initials}</span>
                <div className="sa-grow">
                  <p style={{ margin: 0, fontWeight: 600 }}>
                    {p.role === 'ADMIN' || self ? p.name : <Link to={`/team/${p.id}`} style={{ color: 'inherit' }}>{p.name}</Link>}
                    {self && <span className="sa-hint"> (you)</span>}
                  </p>
                  <p className="sa-hint" style={{ margin: '2px 0 0' }}>{[p.email, p.teamNames.join(', ') || 'No team'].join(' · ')}</p>
                </div>
                <label className="visually-hidden" htmlFor={`role-${p.id}`}>Role for {p.name}</label>
                <select
                  id={`role-${p.id}`} className="sa-select" value={p.role} disabled={self || busy === p.id || !p.memberId}
                  onChange={(e) => void changeRole(p, e.target.value as Role)}
                >
                  {ROLES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
                {!self && p.memberId && <button type="button" className="sa-btn is-xs is-danger-outline" onClick={() => setRemoving(p)}>Remove</button>}
              </div>
            );
          })}
          {!shown.length && <p className="sa-empty" style={{ padding: '16px 0' }}>{q ? 'Nobody matches that search.' : 'Nobody here yet. Invite your first people.'}</p>}
        </div>
        <p className="sa-hint" style={{ marginTop: 8 }}>Team leads verify their team’s work and set their OKRs. Admins manage people, teams, OKRs and appraisals.</p>
      </section>

      <Reactivate />

      {inviting === 'one' && <InviteModal teams={teams.data} onClose={() => setInviting(null)} onSent={invites.reload} />}
      {inviting === 'bulk' && <BulkInviteModal onClose={() => setInviting(null)} onSent={invites.reload} />}
      {removing && <RemoveModal person={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

function InviteModal({ teams, onClose, onSent }: { teams: Team[]; onClose: () => void; onSent: () => void }) {
  const { org, toast } = useStaff();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('MEMBER');
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/orgs/${org.id}/invites`, {
        email: email.trim(), role, name: name.trim() || undefined, teamIds: teamIds.length ? teamIds : undefined, primaryTeamId: teamIds[0] || undefined,
      });
      toast(`Invitation sent to ${email.trim()}.`);
      onSent();
      onClose();
    } catch (err) {
      setError(errorText(err, 'The invitation didn’t send. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Invite someone" busy={busy} onClose={onClose}
      intro="They get an email with a link to join. You can add them to more teams later."
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void send()} disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button>
        </>
      )}
    >
      <div>
        <label className="sa-label" htmlFor="inv-email">Email *</label>
        <input id="inv-email" type="email" className="sa-input" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="name@company.com" />
      </div>
      <div>
        <label className="sa-label" htmlFor="inv-name">Name (optional)</label>
        <input id="inv-name" className="sa-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tolu Adeyemi" />
      </div>
      <div>
        <p className="sa-label" id="inv-role">Role</p>
        <div className="sa-chip-row" role="radiogroup" aria-labelledby="inv-role">
          {ROLES.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={role === v} className="sa-chip" onClick={() => setRole(v)}>{label}</button>)}
        </div>
      </div>
      {teams.length > 0 && role !== 'ADMIN' && (
        <div>
          <p className="sa-label" id="inv-teams">Teams</p>
          <div className="sa-chip-row" role="group" aria-labelledby="inv-teams">
            {teams.map((t) => (
              <button key={t.id} type="button" aria-pressed={teamIds.includes(t.id)} className="sa-chip" onClick={() => setTeamIds((ids) => (ids.includes(t.id) ? ids.filter((x) => x !== t.id) : [...ids, t.id]))}>{t.name}</button>
            ))}
          </div>
          <p className="sa-hint" style={{ marginTop: 6 }}>The first team you pick is their main team.</p>
        </div>
      )}
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}

const TEMPLATE = 'Email,Team,Role\njohn.doe@company.com,Growth,Team Lead\njane.smith@company.com,Operations,Member\n';

function BulkInviteModal({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { org } = useStaff();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BulkResult | null>(null);

  const pick = (f: File | undefined) => {
    setResult(null);
    setError('');
    if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) return setError('Choose an Excel (.xlsx, .xls) or CSV file.');
    if (f.size > 5 * 1024 * 1024) return setError('The file is over 5 MB. Split it into smaller files.');
    setFile(f);
  };

  const template = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'invite-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!file) return setError('Choose a file first.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await api.post<BulkResult>(`/orgs/${org.id}/invites/bulk`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setResult(res.data);
      onSent();
    } catch (err) {
      setError(errorText(err, 'The invitations didn’t send. Check the file and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Invite from a spreadsheet" busy={busy} onClose={onClose}
      intro="One row per person, with the columns Email, Team and Role (Member or Team Lead). Teams that don’t exist yet are skipped."
      footer={result ? <button type="button" className="sa-btn is-dark" onClick={onClose}>Done</button> : (
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void send()} disabled={busy || !file}>{busy ? 'Sending…' : 'Send invitations'}</button>
        </>
      )}
    >
      <div>
        <button type="button" className="sa-link" onClick={template}>Download a template (CSV)</button>
      </div>
      <div>
        <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="visually-hidden" id="bulk-file" onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" className="sa-btn is-outline" onClick={() => input.current?.click()}>{file ? 'Choose a different file' : 'Choose a file'}</button>
        {file && <p className="sa-hint" style={{ marginTop: 6 }}>{file.name}</p>}
      </div>
      {result && (
        <div className="sa-note is-ok">
          <strong>{result.successCount || 0} invited</strong>{result.skippedCount ? `, ${result.skippedCount} skipped` : ''}.
          {(result.errors || []).map((er) => <p key={`${er.row}-${er.email}`} style={{ margin: '4px 0 0', fontSize: 13 }}>Row {er.row}{er.email ? ` (${er.email})` : ''}: {er.error}</p>)}
        </div>
      )}
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}

function RemoveModal({ person, onClose }: { person: Person; onClose: () => void }) {
  const { org, refreshOrg, toast } = useStaff();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async () => {
    if (!org || busy) return;
    setBusy(true);
    try {
      await api.delete(`/orgs/${org.id}/members/${person.memberId}`);
      await refreshOrg();
      toast(`${person.name} has been removed. You can bring them back from People.`);
      onClose();
    } catch (err) {
      setError(errorText(err, 'They weren’t removed. Try again.'));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={`Remove ${person.name}?`} busy={busy} onClose={onClose}
      intro="They lose access to this organisation straight away. You can bring them back later with Reactivate."
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Keep them</button>
          <button type="button" className="sa-btn is-danger" onClick={() => void remove()} disabled={busy}>{busy ? 'Removing…' : 'Remove'}</button>
        </>
      )}
    >
      {error ? <p role="alert" className="sa-form-error">{error}</p> : <p className="sa-hint">Their tasks stay in the record.</p>}
    </Dialog>
  );
}

function Reactivate() {
  const { org, refreshOrg, toast } = useStaff();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('MEMBER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setError('Enter their email address.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/orgs/${org.id}/members/reactivate`, { email: email.trim(), role });
      await refreshOrg();
      toast(`${email.trim()} is back as ${role === 'ADMIN' ? 'an admin' : `a ${roleName(role).toLowerCase()}`}.`);
      setEmail('');
    } catch (err) {
      setError(errorText(err, 'They couldn’t be brought back. Try again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="sa-card sa-pad" style={{ marginTop: 22 }}>
      <h2 className="sa-serif" style={{ margin: '0 0 4px', fontSize: 18 }}>Bring someone back</h2>
      <p className="sa-hint" style={{ margin: '0 0 12px' }}>Reactivate someone who was removed, with their old tasks and history.</p>
      <form onSubmit={(e) => void submit(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="visually-hidden" htmlFor="re-email">Email</label>
        <input id="re-email" type="email" className="sa-input" style={{ flex: '1 1 240px' }} placeholder="Their email address" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} />
        <label className="visually-hidden" htmlFor="re-role">Role</label>
        <select id="re-role" className="sa-select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <button type="submit" className="sa-btn is-sm is-dark" disabled={busy}>{busy ? 'Reactivating…' : 'Reactivate'}</button>
      </form>
      {error && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{error}</p>}
    </section>
  );
}
