import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import Dialog from '../components/Dialog';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { dateLabel } from '../week';
import { useLoad, type Team } from './leadApi';
import type { Person } from './leadModel';

/**
 * Detailed reports: the longer, written appraisal reports for a promotion, a salary review and the like, generated
 * for people, teams or the whole organisation over a date range, then exported as one PDF or a ZIP of PDFs.
 */

type Report = {
  id: string;
  batchId: string | null;
  subjectType: string;
  subjectName: string | null;
  cycle: string;
  status: string;
  summary: string | null;
  createdAt: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  purposes?: string[] | null;
  okrImpactScore?: number | null;
  fallbackReason?: string | null;
  batch?: { id: string; outputFormat: 'SINGLE_PDF' | 'SEPARATE_PDFS'; scope: string } | null;
  subjectUser?: { id: string; name: string | null; email: string; team?: { name: string } | null } | null;
};

type Preview = {
  subjects: Array<{ id: string; name: string }>;
  okrs: Array<{ id: string; title: string; periodStart: string; periodEnd: string; keyResultCount: number }>;
  selectedOkrIds: string[];
  setupSummary: string;
};

const PURPOSES = ['Performance Review', 'Promotion', 'Salary Review', 'Skills Gap Analysis', 'Layoffs', 'Other'];
const SCOPES = [['INDIVIDUALS', 'People'], ['TEAMS', 'Teams'], ['ORGANIZATION', 'Whole organisation']] as const;
type Scope = (typeof SCOPES)[number][0];

const fetchReports = (orgId: string) =>
  api.get<Report[]>(`/orgs/${orgId}/appraisals`).then((r) => (Array.isArray(r.data) ? r.data.filter((a) => a.batchId) : []));
const NO_REPORTS: Report[] = [];

/** A report still being written in the background, or one that couldn't be written. */
type Unfinished = {
  id: string;
  state: 'writing' | 'failed' | 'ready';
  names: string[];
  scope: string;
  purposes: string[];
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  written: number;
  total: number;
};
const fetchUnfinished = (orgId: string) =>
  api.get<Unfinished[]>(`/orgs/${orgId}/appraisal-batches/unfinished`).then((r) => (Array.isArray(r.data) ? r.data.filter((b) => b.state !== 'ready') : []));
const NO_UNFINISHED: Unfinished[] = [];
const POLL_MS = 5000;
const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });
const namesLine = (names: string[]) => `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`;
const fullDate = (iso: string) => `${dateLabel(iso.slice(0, 10))} ${iso.slice(0, 4)}`;

/** Saves a file the API sends, using the signed-in session rather than a link with the token in it. */
async function download(path: string, fallbackName: string) {
  const res = await api.get(path, { responseType: 'blob' });
  const header = String(res.headers?.['content-disposition'] || '');
  const name = /filename="?([^";]+)"?/i.exec(header)?.[1] || fallbackName;
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DetailedReports({ people, teams }: { people: Person[]; teams: Team[] }) {
  const { org, toast } = useStaff();
  const reports = useLoad(fetchReports, org?.id, NO_REPORTS);
  const unfinished = useLoad(fetchUnfinished, org?.id, NO_UNFINISHED);
  const [creating, setCreating] = useState(false);
  const { reload: reloadReports } = reports;
  const { reload: reloadUnfinished } = unfinished;

  // While a report is being written, check every few seconds; once it's done, load the finished reports.
  const writing = unfinished.data.some((b) => b.state === 'writing');
  const wasWriting = useRef(false);
  useEffect(() => {
    if (!writing) {
      if (wasWriting.current) reloadReports();
      wasWriting.current = false;
      return;
    }
    wasWriting.current = true;
    const timer = setInterval(reloadUnfinished, POLL_MS);
    return () => clearInterval(timer);
  }, [writing, reloadReports, reloadUnfinished]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const exportReport = async (r: Report) => {
    if (!org || !r.batchId || busy) return;
    setBusy(r.id);
    try {
      const zip = r.batch?.outputFormat === 'SEPARATE_PDFS';
      await download(`/orgs/${org.id}/appraisals/${r.batchId}/${zip ? 'export.zip' : 'export'}`, zip ? 'appraisals.zip' : 'appraisal.pdf');
    } catch (err) {
      toast(errorText(err, 'The export didn’t download. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (r: Report) => {
    if (!org || busy) return;
    setBusy(r.id);
    try {
      await api.delete(`/orgs/${org.id}/appraisals/${r.id}`);
      toast('Report deleted.');
      setConfirm(null);
      reports.reload();
    } catch (err) {
      toast(errorText(err, 'The report wasn’t deleted. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const removeUnfinished = async (b: Unfinished) => {
    if (!org || busy) return;
    setBusy(b.id);
    try {
      await api.delete(`/orgs/${org.id}/appraisals/${b.id}`);
      toast('Report deleted.');
      reloadUnfinished();
      reloadReports();
    } catch (err) {
      toast(errorText(err, 'The report wasn’t deleted. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  // Group a batch's reports together: one row per batch, named after its subjects. Unfinished ones have their own row.
  const batches = useMemo(() => {
    const skip = new Set(unfinished.data.map((b) => b.id));
    const map = new Map<string, Report[]>();
    for (const r of reports.data) {
      if (skip.has(r.batchId as string)) continue;
      map.set(r.batchId as string, [...(map.get(r.batchId as string) || []), r]);
    }
    return [...map.values()];
  }, [reports.data, unfinished.data]);

  return (
    <section style={{ marginTop: 30 }}>
      <div className="sa-head-row is-end">
        <div>
          <h2 className="sa-serif sa-section-title">Detailed reports</h2>
          <p className="sa-hint" style={{ marginTop: 4 }}>Longer written reports for a promotion, salary review or skills review, over any dates. Export them as PDF.</p>
        </div>
        <button type="button" className="sa-btn is-outline" onClick={() => setCreating(true)}>+ Detailed report</button>
      </div>
      <div className="sa-card" style={{ marginTop: 12, padding: '4px 20px' }}>
        {!reports.loaded && <p className="sa-loading" role="status">Loading reports…</p>}
        {reports.failed && <p role="alert" className="sa-form-error">Reports didn’t load. <button type="button" className="sa-link" onClick={reports.reload}>Try again</button></p>}
        {unfinished.data.map((b) => {
          const names = [...b.names].sort(byName);
          return (
            <div key={b.id} className="sa-list-row">
              <div className="sa-grow">
                <p style={{ margin: 0, fontWeight: 600 }}>{namesLine(names)}</p>
                <p className="sa-hint" style={{ margin: '2px 0 0' }}>
                  {[names.length > 1 ? `${names.length} ${b.scope === 'TEAMS' ? 'teams' : 'people'}` : '', b.purposes.join(', '), `${dateLabel(b.periodStart.slice(0, 10))} – ${fullDate(b.periodEnd)}`].filter(Boolean).join(' · ')}
                </p>
                {b.state === 'writing' ? (
                  <p className="sa-hint" role="status" style={{ margin: '2px 0 0', fontWeight: 600 }}>
                    Being written{b.total > 1 ? ` · ${b.written} of ${b.total} done` : ''}. This can take a few minutes; you can leave this page.
                  </p>
                ) : (
                  <p className="sa-form-error" style={{ margin: '2px 0 0' }}>This report couldn’t be written. Delete it and try again.</p>
                )}
              </div>
              {b.state === 'failed' && (
                <button type="button" className="sa-btn is-xs is-danger-outline" disabled={busy === b.id} onClick={() => void removeUnfinished(b)}>Delete</button>
              )}
            </div>
          );
        })}
        {batches.map((group) => {
          const first = group[0];
          // Alphabetical, the order the PDF follows.
          const names = group
            .map((r) => r.subjectName || r.subjectUser?.name || r.subjectUser?.email || 'Organisation')
            .sort(byName);
          return (
            <div key={first.batchId} className="sa-list-row">
              <div className="sa-grow">
                <p style={{ margin: 0, fontWeight: 600 }}>{namesLine(names)}</p>
                <p className="sa-hint" style={{ margin: '2px 0 0' }}>
                  {[names.length > 1 ? `${names.length} ${first.subjectType === 'TEAM' ? 'teams' : 'people'}` : '', (first.purposes || []).join(', '), first.periodStart && first.periodEnd ? `${dateLabel(first.periodStart.slice(0, 10))} – ${fullDate(first.periodEnd)}` : first.cycle, `made ${fullDate(first.createdAt)}`]
                    .filter(Boolean).join(' · ')}
                </p>
                {first.fallbackReason && <p className="sa-hint" style={{ margin: '2px 0 0' }}>Written without the assistant: {first.fallbackReason}</p>}
              </div>
              {confirm === first.batchId ? (
                <>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--danger)' }}>Delete {group.length === 1 ? 'this report' : `these ${group.length} reports`}? This can’t be undone.</span>
                  <button type="button" className="sa-btn is-xs is-danger" disabled={busy !== null} onClick={() => void (async () => { for (const r of group) await remove(r); })()}>Delete</button>
                  <button type="button" className="sa-btn is-xs" onClick={() => setConfirm(null)}>Keep</button>
                </>
              ) : (
                <>
                  <button type="button" className="sa-btn is-xs is-outline" disabled={busy === first.id} onClick={() => void exportReport(first)}>
                    {busy === first.id ? 'Preparing…' : first.batch?.outputFormat === 'SEPARATE_PDFS' ? 'Download ZIP' : 'Download PDF'}
                  </button>
                  <button type="button" className="sa-btn is-xs is-danger-outline" onClick={() => setConfirm(first.batchId)}>Delete</button>
                </>
              )}
            </div>
          );
        })}
        {reports.loaded && !reports.failed && !batches.length && !unfinished.data.length && <p className="sa-empty" style={{ padding: '16px 0' }}>No detailed reports yet.</p>}
      </div>
      {creating && <CreateReport people={people} teams={teams} onClose={() => setCreating(false)} onCreated={() => { reloadUnfinished(); reloadReports(); }} />}
    </section>
  );
}

function CreateReport({ people, teams, onClose, onCreated }: { people: Person[]; teams: Team[]; onClose: () => void; onCreated: () => void }) {
  const { org, today, toast } = useStaff();
  const [scope, setScope] = useState<Scope>('INDIVIDUALS');
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [periodStart, setPeriodStart] = useState(`${today.slice(0, 4)}-01-01`);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [purposes, setPurposes] = useState<string[]>(['Performance Review']);
  const [other, setOther] = useState('');
  const [focus, setFocus] = useState('');
  const [format, setFormat] = useState<'SINGLE_PDF' | 'SEPARATE_PDFS'>('SINGLE_PDF');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [okrIds, setOkrIds] = useState<string[] | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const subjects = scope === 'TEAMS'
    ? teams.map((t) => ({ id: t.id, label: t.name }))
    : scope === 'INDIVIDUALS' ? people.filter((p) => p.role !== 'ADMIN').map((p) => ({ id: p.id, label: p.name })) : [];
  const purposeList = purposes.map((p) => (p === 'Other' ? other.trim() : p)).filter(Boolean);
  const ready = (scope === 'ORGANIZATION' || subjectIds.length > 0) && periodStart && periodEnd && periodEnd >= periodStart;
  const okrKey = okrIds ? okrIds.join() : '';

  useEffect(() => {
    if (!org || !ready) return;
    let cancelled = false;
    setLoadingPreview(true);
    const timer = setTimeout(() => {
      api.post<Preview>(`/orgs/${org.id}/appraisals/preview`, {
        scope, subjectIds, periodStart, periodEnd, purposes: purposeList, customFocus: focus || undefined, selectedOkrIds: okrIds ?? undefined,
      })
        .then((r) => !cancelled && setPreview(r.data))
        .catch(() => !cancelled && setPreview(null))
        .finally(() => !cancelled && setLoadingPreview(false));
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // purposeList and focus feed the summary only; okrKey stands for okrIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org, ready, scope, subjectIds, periodStart, periodEnd, purposes.join(), other, focus, okrKey]);

  const chosenOkrs = okrIds ?? preview?.selectedOkrIds ?? [];
  const toggleOkr = (id: string) => setOkrIds(chosenOkrs.includes(id) ? chosenOkrs.filter((x) => x !== id) : [...chosenOkrs, id]);
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const create = async () => {
    if (scope !== 'ORGANIZATION' && !subjectIds.length) return setError(scope === 'TEAMS' ? 'Choose at least one team.' : 'Choose at least one person.');
    if (!periodStart || !periodEnd || periodEnd < periodStart) return setError('Choose dates, with the end after the start.');
    if (!purposeList.length) return setError('Choose what the report is for.');
    if (!org || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/orgs/${org.id}/appraisals/generate`, {
        scope, subjectIds, outputFormat: format, periodStart, periodEnd, purposes: purposeList, customFocus: focus || undefined, selectedOkrIds: chosenOkrs,
      });
      toast('The report is being written. It’ll appear under Detailed reports in a few minutes.');
      onCreated();
      onClose();
    } catch (err) {
      setError(errorText(err, 'The report wasn’t generated. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="New detailed report" busy={busy} onClose={onClose} width={720}
      intro="Choose who it’s about, the dates and what it’s for. It’s written from their tasks, OKRs and self-reviews in that time."
      footer={(
        <>
          <button type="button" className="sa-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn is-accent" onClick={() => void create()} disabled={busy}>{busy ? 'Writing the report…' : 'Generate report'}</button>
        </>
      )}
    >
      <div>
        <p className="sa-label" id="rep-scope">Who it’s about</p>
        <div className="sa-chip-row" role="radiogroup" aria-labelledby="rep-scope">
          {SCOPES.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={scope === value} className="sa-chip" onClick={() => { setScope(value); setSubjectIds([]); setOkrIds(null); }}>{label}</button>
          ))}
        </div>
        {subjects.length > 0 && (
          <div className="sa-chip-row" role="group" aria-label={scope === 'TEAMS' ? 'Teams' : 'People'} style={{ marginTop: 10 }}>
            {subjects.map((s) => <button key={s.id} type="button" aria-pressed={subjectIds.includes(s.id)} className="sa-chip" onClick={() => { setSubjectIds(toggle(subjectIds, s.id)); setOkrIds(null); setError(''); }}>{s.label}</button>)}
          </div>
        )}
        {scope !== 'ORGANIZATION' && !subjects.length && <p className="sa-hint" style={{ marginTop: 6 }}>{scope === 'TEAMS' ? 'No teams yet.' : 'Nobody to report on yet.'}</p>}
      </div>
      <div className="sa-cycle-fields" style={{ marginTop: 0 }}>
        <label>From<input type="date" className="sa-input" value={periodStart} onChange={(e) => { setPeriodStart(e.target.value); setOkrIds(null); }} /></label>
        <label>To<input type="date" className="sa-input" value={periodEnd} onChange={(e) => { setPeriodEnd(e.target.value); setOkrIds(null); }} /></label>
      </div>
      <div>
        <p className="sa-label" id="rep-purpose">What it’s for</p>
        <div className="sa-chip-row" role="group" aria-labelledby="rep-purpose">
          {PURPOSES.map((p) => <button key={p} type="button" aria-pressed={purposes.includes(p)} className="sa-chip" onClick={() => { setPurposes(toggle(purposes, p)); setError(''); }}>{p}</button>)}
        </div>
        {purposes.includes('Other') && <input aria-label="Other purpose" className="sa-input" style={{ marginTop: 8 }} value={other} onChange={(e) => setOther(e.target.value)} placeholder="e.g. Probation review" />}
      </div>
      <div>
        <label className="sa-label" htmlFor="rep-focus">Anything to focus on (optional)</label>
        <input id="rep-focus" className="sa-input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. Leadership and client work" />
      </div>
      <div>
        <p className="sa-label" id="rep-okrs">OKRs to include{loadingPreview ? ' · checking…' : ''}</p>
        {preview?.okrs.length ? (
          <div className="sa-chip-row" role="group" aria-labelledby="rep-okrs">
            {preview.okrs.map((o) => (
              <button key={o.id} type="button" aria-pressed={chosenOkrs.includes(o.id)} className="sa-chip" onClick={() => toggleOkr(o.id)}>
                {o.title} · {o.keyResultCount} KR{o.keyResultCount === 1 ? '' : 's'}
              </button>
            ))}
          </div>
        ) : (
          <p className="sa-hint">{ready ? (loadingPreview ? 'Looking for OKRs in those dates…' : 'No OKRs in those dates.') : 'Choose who it’s about and the dates to see their OKRs.'}</p>
        )}
      </div>
      {scope !== 'ORGANIZATION' && subjectIds.length > 1 && (
        <div>
          <p className="sa-label" id="rep-format">Download as</p>
          <div className="sa-chip-row" role="radiogroup" aria-labelledby="rep-format">
            <button type="button" role="radio" aria-checked={format === 'SINGLE_PDF'} className="sa-chip" onClick={() => setFormat('SINGLE_PDF')}>One PDF</button>
            <button type="button" role="radio" aria-checked={format === 'SEPARATE_PDFS'} className="sa-chip" onClick={() => setFormat('SEPARATE_PDFS')}>A PDF each, in a ZIP</button>
          </div>
        </div>
      )}
      {preview?.setupSummary && <p className="sa-note" style={{ background: 'var(--soft)', margin: 0 }}>{preview.setupSummary}</p>}
      {error && <p role="alert" className="sa-form-error">{error}</p>}
    </Dialog>
  );
}
