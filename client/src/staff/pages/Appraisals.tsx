import { useMemo } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useStaff } from '../staffContext';
import { stateOf } from '../taskModel';
import AppraisalModal from '../lead/AppraisalModal';
import DetailedReports from '../lead/DetailedReports';
import { fetchSignedAppraisals, fetchTeams, useLoad, type SignedAppraisal, type Team } from '../lead/leadApi';
import { personDraft, reviewWordOf, teamDraft, teamsOf, type Draft } from '../lead/leadModel';
import { reviewOf, selfReviewText, useLeadData, useSubmittedReviews } from '../lead/useLeadData';

const NO_TEAMS: Team[] = [];
const NO_SIGNED: SignedAppraisal[] = [];

type Row = {
  key: string; initials: string; name: string; sub: string; draft: Draft; signed: SignedAppraisal | null;
  subject: { type: 'INDIVIDUAL' | 'TEAM'; id: string }; status: string; tone: string; action: string;
};

/**
 * Appraisals (admin): everyone's appraisal for the cycle, worked out from verified work, OKRs and the self-review.
 * The admin reads each one and signs it off. Detailed written reports sit underneath.
 */
export default function Appraisals() {
  const { role, org } = useStaff();
  const { people, cycle, krs, reviews, tasks, today } = useLeadData();
  const submitted = useSubmittedReviews(cycle.reviewYear);
  const teams = useLoad(role === 'admin' ? fetchTeams : null, org?.id, NO_TEAMS);
  const signed = useLoad(role === 'admin' ? fetchSignedAppraisals : null, org?.id, NO_SIGNED);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'teams' ? 'teams' : 'people';
  const openKey = params.get('person') ? `p:${params.get('person')}` : params.get('team') ? `t:${params.get('team')}` : null;

  const live = useMemo(() => tasks.filter((t) => stateOf(t) !== 'cancelled'), [tasks]);
  const thisCycle = signed.data.filter((a) => a.cycle === cycle.reviewYear);
  const signedIds = new Set(thisCycle.filter((a) => a.subjectType === 'INDIVIDUAL' && a.subjectUserId).map((a) => a.subjectUserId as string));
  const summaries = teamsOf(teams.data);

  const personRows: Row[] = people.filter((p) => p.role !== 'ADMIN').map((p) => {
    const word = reviewWordOf(reviews.data, p.id);
    const draft = personDraft(p, live, krs, word, selfReviewText(reviewOf(submitted.data, p.id)), today);
    const done = thisCycle.find((a) => a.subjectType === 'INDIVIDUAL' && a.subjectUserId === p.id) || null;
    const [status, tone] = done ? ['SIGNED OFF', 'is-ok'] : draft.thin ? ['NOT ENOUGH EVIDENCE', 'is-wait'] : word === 'sent' ? ['DRAFT READY', 'is-dark'] : ['WAITING FOR SELF-REVIEW', ''];
    return {
      key: `p:${p.id}`, initials: p.initials, name: p.name, draft, signed: done, subject: { type: 'INDIVIDUAL', id: p.id }, status, tone,
      sub: `${p.teamNames[0] || 'No team'} · ${draft.verifiedTasks} verified ${draft.verifiedTasks === 1 ? 'task' : 'tasks'}`,
      action: done ? 'View' : 'Open',
    };
  });
  const teamRows: Row[] = summaries.map((t) => {
    const draft = teamDraft(t, people, live, krs, signedIds, today);
    const done = thisCycle.find((a) => a.subjectType === 'TEAM' && a.subjectTeamId === t.id) || null;
    const [status, tone] = done ? ['SIGNED OFF', 'is-ok'] : ['DRAFT READY', 'is-dark'];
    const signedCount = t.peopleIds.filter((id) => signedIds.has(id)).length;
    return {
      key: `t:${t.id}`, initials: t.name.slice(0, 2).toUpperCase(), name: `${t.name} team`, draft, signed: done, subject: { type: 'TEAM', id: t.id }, status, tone,
      sub: `Lead: ${t.leadName} · ${signedCount} of ${t.peopleIds.length} individual appraisals signed`, action: done ? 'View' : 'Open',
    };
  });

  if (role !== 'admin') return <Navigate to="/home" replace />;
  const rows = tab === 'teams' ? teamRows : personRows;
  const open = [...personRows, ...teamRows].find((r) => r.key === openKey) || null;
  const setOpen = (key: string | null) => {
    const next: Record<string, string> = tab === 'teams' ? { tab: 'teams' } : {};
    if (key) next[key.startsWith('p:') ? 'person' : 'team'] = key.slice(2);
    setParams(next, { replace: true });
  };

  return (
    <>
      <h1 className="sa-serif sa-page-title">Appraisals · {cycle.label}</h1>
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>
        You don’t generate appraisals. Apraizal drafts each one automatically from verified work, OKR check-ins and the self-review: as soon as someone sends their self-review, and for everyone else on {cycle.endText} when the cycle closes. You read them and sign them off.
      </p>

      <div role="tablist" aria-label="Appraisal type" className="sa-tabs">
        <button type="button" role="tab" aria-selected={tab === 'people'} className="sa-tab" onClick={() => setParams({}, { replace: true })}>
          People <span className="sa-mono">{personRows.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'teams'} className="sa-tab" onClick={() => setParams({ tab: 'teams' }, { replace: true })}>
          Teams <span className="sa-mono">{teamRows.length}</span>
        </button>
      </div>
      <p className="sa-hint" style={{ marginTop: 8 }}>
        {tab === 'teams' ? 'Team appraisals summarise each team’s verified work and OKR progress for the cycle.' : 'Drafts with too little verified work show “Not enough evidence” instead of a score, so nobody is marked down for missing data.'}
      </p>

      <div className="sa-card" style={{ marginTop: 12, overflow: 'hidden' }}>
        {rows.map((r) => (
          <div key={r.key} className="sa-attn">
            <span className="sa-initials" aria-hidden>{r.initials}</span>
            <div className="sa-attn-text" style={{ flex: '1 1 220px' }}>
              <p>{r.name}</p>
              <p className="sa-hint" style={{ margin: 0 }}>{r.sub}</p>
            </div>
            <span className={`sa-badge ${r.tone}`}>{r.status}</span>
            <button type="button" className="sa-btn is-sm is-outline" onClick={() => setOpen(r.key)}>{r.action}</button>
          </div>
        ))}
        {!rows.length && <p className="sa-empty">{tab === 'teams' ? (teams.loaded ? 'No teams yet.' : 'Loading…') : 'Nobody to appraise yet.'}</p>}
      </div>

      <DetailedReports people={people} teams={teams.data} />

      {open && (
        <AppraisalModal
          draft={open.draft} subject={open.subject} cycle={cycle.reviewYear} cycleLine={cycle.line} signed={open.signed}
          onClose={() => setOpen(null)} onSigned={signed.reload}
        />
      )}
    </>
  );
}
