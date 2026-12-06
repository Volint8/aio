import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { daysOverdue, isOpen, stateOf } from '../taskModel';
import AppraisalModal from '../lead/AppraisalModal';
import KrComments from '../lead/KrComments';
import {
  createTeam, deleteTeam, fetchSignedAppraisals, fetchTeams, updateTeam, useLoad, type SignedAppraisal, type Team,
} from '../lead/leadApi';
import { okrAverage, personLine, reviewWordOf, teamDraft, teamsOf, type Person, type TeamSummary } from '../lead/leadModel';
import { useLeadData } from '../lead/useLeadData';

const NO_TEAMS: Team[] = [];
const NO_SIGNED: SignedAppraisal[] = [];
const size = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** Teams (admin): a card per team, and create a team. */
export function Teams() {
  const { role, org } = useStaff();
  const { people, krs, tasks, today } = useLeadData();
  const teams = useLoad(role === 'admin' ? fetchTeams : null, org?.id, NO_TEAMS);
  const summaries = useMemo(() => teamsOf(teams.data), [teams.data]);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const creating = params.get('new') === '1';

  if (role !== 'admin') return <Navigate to="/home" replace />;

  return (
    <>
      <div className="sa-head-row is-end">
        <div>
          <h1 className="sa-serif sa-page-title">Teams</h1>
          <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>Create and manage teams here. Each team has a lead who verifies the members’ work and sets their OKRs.</p>
        </div>
        <div className="sa-head-action">
          <button type="button" className="sa-btn is-accent" onClick={() => setParams({ new: '1' })}>+ Create Team</button>
          <p className="sa-hint">Pick a name, a team lead and members.</p>
        </div>
      </div>

      {!teams.loaded && <p className="sa-loading" role="status" style={{ marginTop: 18 }}>Loading teams…</p>}
      {teams.failed && (
        <div className="sa-card sa-pad" role="alert" style={{ marginTop: 18 }}>
          <p style={{ margin: '0 0 12px' }}>We couldn’t load your teams. Check your connection and try again.</p>
          <button type="button" className="sa-btn is-sm" onClick={teams.reload}>Try again</button>
        </div>
      )}
      <div className="sa-team-cards">
        {summaries.map((t) => {
          const tt = tasks.filter((x) => x.assigneeId && t.peopleIds.includes(x.assigneeId) && stateOf(x) !== 'cancelled');
          const open = tt.filter((x) => isOpen(stateOf(x))).length;
          const wait = tt.filter((x) => stateOf(x) === 'submitted').length;
          const over = tt.filter((x) => daysOverdue(x, today) > 0).length;
          const okr = okrAverage(krs.filter((k) => k.assignee && t.peopleIds.includes(k.assignee.id)));
          return (
            <Link key={t.id} to={`/teams/${t.id}`} className="sa-card sa-team-card">
              <span className="sa-serif" style={{ fontSize: 20, fontWeight: 700 }}>{t.name}</span>
              <span className="sa-hint" style={{ fontSize: 13 }}>Lead: {t.leadName} · {size(t.peopleIds.length)}</span>
              <span style={{ marginTop: 10, fontSize: 13, color: over ? '#8A3B1F' : 'var(--muted-2)' }}>
                {[`${open} open`, wait ? `${wait} to verify` : '', over ? `${over} overdue` : 'nothing overdue'].filter(Boolean).join(' · ')}
              </span>
              <span className="sa-bar" aria-hidden><span style={{ width: `${okr}%` }} /></span>
              <span className="sa-hint">OKRs {okr}% on average</span>
            </Link>
          );
        })}
      </div>
      {teams.loaded && !teams.failed && !summaries.length && (
        <div className="sa-card sa-pad" style={{ marginTop: 18 }}>
          <p style={{ margin: 0, fontWeight: 600 }}>No teams yet</p>
          <p className="sa-hint" style={{ marginTop: 4 }}>Create your first team. Its lead verifies the members’ work and sets their OKRs.</p>
        </div>
      )}

      {creating && (
        <TeamFormModal
          people={people} team={null} onClose={() => setParams({}, { replace: true })}
          onSaved={(id) => { teams.reload(); navigate(id ? `/teams/${id}` : '/teams', { replace: true }); }}
        />
      )}
    </>
  );
}

/** One team (admin): its people, its OKRs with comments, editing, and the team appraisal. */
export function TeamDetail() {
  const { teamId = '' } = useParams();
  const { role, org } = useStaff();
  const { people, cycle, board, krs, reviews, tasks, today } = useLeadData();
  const teams = useLoad(role === 'admin' ? fetchTeams : null, org?.id, NO_TEAMS);
  const signed = useLoad(role === 'admin' ? fetchSignedAppraisals : null, org?.id, NO_SIGNED);
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [appraising, setAppraising] = useState(false);

  if (role !== 'admin') return <Navigate to="/home" replace />;
  const raw = teams.data.find((t) => t.id === teamId);
  const team = raw ? teamsOf([raw])[0] : null;
  const back = <Link to="/teams" className="sa-back">← Back to Teams</Link>;
  if (!team) {
    return (
      <>
        {back}
        <div className="sa-card sa-pad" style={{ marginTop: 12 }}>
          <p style={{ margin: 0, fontWeight: 600 }}>{teams.loaded ? 'This team doesn’t exist any more.' : 'Loading…'}</p>
        </div>
      </>
    );
  }

  const leadFirst = team.leadName.split(' ')[0];
  const teamKrs = krs.filter((k) => k.assignee && team.peopleIds.includes(k.assignee.id));
  const signedIds = new Set(signed.data.filter((a) => a.subjectType === 'INDIVIDUAL' && a.cycle === cycle.reviewYear && a.subjectUserId).map((a) => a.subjectUserId as string));
  const teamSigned = signed.data.find((a) => a.subjectType === 'TEAM' && a.subjectTeamId === team.id && a.cycle === cycle.reviewYear) || null;
  const live = tasks.filter((t) => stateOf(t) !== 'cancelled');
  const parentOf = (okrId: string) => board.data.objectives.find((o) => o.id === okrId);

  return (
    <>
      {back}
      <section className="sa-card sa-pad" style={{ marginTop: 8 }}>
        <div className="sa-person-head">
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <h1 className="sa-serif" style={{ margin: 0, fontSize: 26 }}>{team.name}</h1>
            <p className="sa-hint" style={{ marginTop: 2, fontSize: 13 }}>Lead: {team.leadName} · {size(team.peopleIds.length)}</p>
          </div>
          <div className="sa-person-actions">
            <button type="button" className="sa-btn is-sm is-outline" onClick={() => setEditing(true)}>Edit team</button>
            <button type="button" className="sa-btn is-sm is-dark" onClick={() => setAppraising(true)}>Team appraisal</button>
          </div>
        </div>
        <p className="sa-hint" style={{ marginTop: 12 }}>The lead verifies the members’ work and sets their OKRs. You verify the lead’s own work.</p>
      </section>

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 24 }}>People</h2>
      <div className="sa-card sa-people">
        {team.peopleIds.map((id) => {
          const p = people.find((x) => x.id === id);
          if (!p) return null;
          const line = personLine(p.id, live, krs, reviewWordOf(reviews.data, p.id), today);
          return (
            <Link key={id} to={`/team/${id}`} state={{ from: 'teamDetail', teamId: team.id, teamName: team.name }} className="sa-person-row">
              <span className="sa-initials" aria-hidden>{p.initials}</span>
              <span className="sa-person-text">
                <span className="sa-person-name">{p.name} <span>· {id === team.leadId ? 'Team lead' : p.title}</span></span>
                <span className={`sa-person-line${line.alert ? ' is-alert' : ''}`}>{line.text}</span>
              </span>
              <span className="sa-open" aria-hidden>Open →</span>
            </Link>
          );
        })}
        {!team.peopleIds.length && <p className="sa-empty">Nobody in this team yet. Use Edit team to add people.</p>}
      </div>

      <h2 className="sa-serif" style={{ fontSize: 20, marginTop: 24 }}>Team OKRs</h2>
      <p className="sa-hint" style={{ marginTop: 4 }}>Set by {team.leadName}. You can see them and leave a comment; {leadFirst} is notified.</p>
      {teamKrs.map((k) => {
        const parent = parentOf(k.okrId);
        return (
          <article key={k.id} className="sa-card sa-kr-card">
            <div className="sa-kr-card-top">
              <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                <p style={{ fontSize: 15, fontWeight: 700 }}>{k.objective}</p>
                <p style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 2 }}>KR: {k.title} · <span style={{ color: 'var(--muted)' }}>{k.assignee?.name || k.assignee?.email}</span></p>
                <p className="sa-hint" style={{ marginTop: 2 }}>
                  {k.verifiedCount} of {k.taskCount} linked tasks verified · {parent?.isOrgObjective ? `supports “${parent.title}”` : 'personal development'}
                </p>
              </div>
              <span className="sa-mono" style={{ fontSize: 20, fontWeight: 600 }}>{k.progressPct}%</span>
            </div>
            <div className="sa-bar" aria-hidden><span style={{ width: `${Math.min(100, Math.max(0, k.progressPct))}%` }} /></div>
            <KrComments kr={k} onPosted={board.reload} />
          </article>
        );
      })}
      {board.loaded && !teamKrs.length && <p className="sa-hint" style={{ marginTop: 8 }}>This team has no OKRs yet. {leadFirst} sets them for each member.</p>}

      {editing && raw && (
        <TeamFormModal
          people={people} team={raw} onClose={() => setEditing(false)}
          onSaved={(id) => { teams.reload(); if (!id) navigate('/teams', { replace: true }); }}
        />
      )}
      {appraising && (
        <AppraisalModal
          draft={teamDraft(team, people, live, krs, signedIds, today)} subject={{ type: 'TEAM', id: team.id }} cycle={cycle.reviewYear} cycleLine={cycle.line}
          signed={teamSigned} onClose={() => setAppraising(false)} onSigned={signed.reload}
        />
      )}
    </>
  );
}

/** Create or edit a team: a name, one lead and the members. Editing can also delete it. */
function TeamFormModal({ people, team, onClose, onSaved }: {
  people: Person[]; team: Team | null; onClose: () => void; onSaved: (teamId: string | null) => void;
}) {
  const { org, toast, refreshOrg } = useStaff();
  const staff = people.filter((p) => p.role !== 'ADMIN').sort((a, b) => a.name.localeCompare(b.name));
  const start: TeamSummary | null = team ? teamsOf([team])[0] : null;
  // A saved lead whose role was changed away from Team lead can't lead the team any more. They stay in it as a member.
  const formerLead = start?.leadId && !staff.some((p) => p.id === start.leadId && p.role === 'TEAM_LEAD')
    ? people.find((p) => p.id === start.leadId) || null
    : null;
  const [name, setName] = useState(team?.name || '');
  const [lead, setLead] = useState(formerLead ? '' : start?.leadId || '');
  const [members, setMembers] = useState<string[]>(
    start ? start.peopleIds.filter((id) => id !== start.leadId || Boolean(formerLead && formerLead.role !== 'ADMIN')) : [],
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id: string) => setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  // Tapping the chosen lead again leaves the team without a lead.
  const pickLead = (id: string) => {
    if (lead === id) { setLead(''); setError(''); return; }
    setLead(id);
    setMembers((m) => m.filter((x) => x !== id));
    setError('');
  };

  const save = async () => {
    if (!name.trim()) return setError('Give the team a name.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    const input = { name: name.trim(), leadUserId: lead || undefined, memberUserIds: members };
    try {
      if (team) await updateTeam(org.id, team.id, input);
      const created = team ? null : await createTeam(org.id, input);
      await refreshOrg();
      const leadFirst = people.find((p) => p.id === lead)?.first;
      toast(team ? 'Team saved.' : leadFirst ? `${input.name} created. ${leadFirst} can now verify the team’s work.` : `${input.name} created. You verify its work until it has a lead.`);
      onSaved(team ? team.id : (created?.data?.id as string | undefined) || null);
      onClose();
    } catch (err) {
      setError(errorText(err, 'The team didn’t save. Try again.'));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!org || !team || busy) return;
    setBusy(true);
    try {
      await deleteTeam(org.id, team.id);
      await refreshOrg();
      toast(`${team.name} deleted. Its people keep their tasks and OKRs.`);
      onSaved(null);
      onClose();
    } catch (err) {
      setError(errorText(err, 'The team wasn’t deleted. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={team ? 'Edit team' : 'Create a team'} busy={busy} onClose={onClose}
      intro="People, roles and teams stay in step across the app."
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : team ? 'Save changes' : 'Create team'}</button>
        </>
      )}
    >
      <div>
        <label className="sa-label" htmlFor="team-name">Team name *</label>
        <input id="team-name" className="sa-input" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="e.g. Finance" />
      </div>
      <div>
        <p className="sa-label" id="team-lead">Team lead</p>
        <div className="sa-chip-row" role="radiogroup" aria-labelledby="team-lead">
          {staff.filter((p) => p.role === 'TEAM_LEAD').map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={lead === p.id} className="sa-chip" onClick={() => pickLead(p.id)}>{p.name}</button>
          ))}
        </div>
        {formerLead && (
          <p className="sa-hint" role="status" style={{ marginTop: 6, color: 'var(--danger)' }}>
            {formerLead.name} led this team but no longer has the Team lead role, so they’re listed as a member now. Choose a new lead, or save without one.
          </p>
        )}
        <p className="sa-hint" style={{ marginTop: 6 }}>
          {staff.some((p) => p.role === 'TEAM_LEAD')
            ? 'The lead verifies the team’s work and sets their OKRs. You verify the lead’s own work. Only people with the Team lead role are listed; change roles in People.'
            : 'Nobody has the Team lead role yet. Give someone that role in People, or save the team without a lead and you verify its work.'}
        </p>
      </div>
      <div>
        <p className="sa-label" id="team-members">Members</p>
        <div className="sa-chip-row" role="group" aria-labelledby="team-members">
          {staff.filter((p) => p.id !== lead).map((p) => (
            <button key={p.id} type="button" aria-pressed={members.includes(p.id)} className="sa-chip" onClick={() => toggle(p.id)}>{p.name}</button>
          ))}
        </div>
        <p className="sa-hint" style={{ marginTop: 6 }}>Tap to add or remove. Invite new people from People first, then add them here.</p>
      </div>
      {team && (
        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14 }}>
          {confirming ? (
            <>
              <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 600, color: 'var(--danger)' }}>
                Delete this team? People stay in {org?.name || 'the organisation'} with their tasks and OKRs; they just won’t belong to a team.
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="sa-btn is-sm is-danger" onClick={() => void remove()} disabled={busy}>Yes, delete</button>
                <button type="button" className="sa-btn is-sm" onClick={() => setConfirming(false)} disabled={busy}>Keep team</button>
              </div>
            </>
          ) : (
            <button type="button" className="sa-btn is-sm is-danger-outline" onClick={() => setConfirming(true)}>Delete team</button>
          )}
        </div>
      )}
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}
