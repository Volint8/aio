import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { stateOf, type ServerTask, type TaskState } from '../taskModel';
import { doneDayOf, isOverdue, PILL_LABEL, priorityOf } from '../tracker';
import { pageActions } from '../taskActions';
import {
  activityLine, evidenceHref, evidenceName, nameOf, reviewerName, shortDate, uploadProblem, UPLOAD_ACCEPT,
  type ActivityEntry, type Attachment, type TaskComment,
} from '../taskDetailModel';
import { addComment, addEvidenceLink, errorText, fetchActivity, fetchTask, uploadEvidence } from '../taskApi';
import { dateLabel } from '../week';
import { dueDayOf } from '../taskModel';
import { useTaskAction } from '../useTaskAction';
import AlertModal from '../lead/AlertModal';
import { ALERT_PRESETS, type AlertRequest } from '../lead/leadText';
import VerifyComposer, { type ComposeKind } from '../lead/VerifyComposer';
import { canVerify, peopleOf, verifierOf } from '../lead/leadModel';

const STEPS = ['To do', 'In progress', 'In review', 'Verified'];
const stepOf = (state: TaskState) => (state === 'todo' ? 0 : state === 'submitted' ? 2 : state === 'verified' ? 3 : 1);
const BACK: Record<string, [string, string]> = {
  dash: ['/home', 'Back to Dashboard'],
  okrs: ['/goals', 'Back to OKRs'],
  track: ['/tasks', 'Back to Task Tracker'],
  team: ['/team', 'Back to My Team'],
  appraisals: ['/appraisals', 'Back to Appraisals'],
};
type From = { from?: string; personId?: string; teamId?: string; teamName?: string } | null;

type LoadState = 'loading' | 'ready' | 'missing' | 'error';

/** One task: status, steps, description, evidence, activity and comments, with its actions and details beside it. */
export default function TaskPage() {
  const { taskId = '' } = useParams();
  const { user } = useAuth();
  const { org, role, allTasks, today, toast } = useStaff();
  const navigate = useNavigate();
  const location = useLocation();
  const me = user?.id || '';
  const nav = (location.state as From) || null;
  const from = nav?.from || 'track';
  const people = peopleOf(org);
  let [backTo, backLabel] = BACK[from] || BACK.track;
  if (from === 'team' && role === 'admin') backLabel = 'Back to Team leads';
  if (from === 'person' && nav?.personId) [backTo, backLabel] = [`/team/${nav.personId}`, `Back to ${people.find((p) => p.id === nav.personId)?.name || 'their page'}`];
  if (from === 'teamDetail' && nav?.teamId) [backTo, backLabel] = [`/teams/${nav.teamId}`, `Back to ${nav.teamName || 'team'}`];
  const listed = allTasks.find((t) => t.id === taskId);
  const [compose, setCompose] = useState<ComposeKind | null>(null);
  const [alert, setAlert] = useState<AlertRequest | null>(null);

  const [detail, setDetail] = useState<ServerTask | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [adding, setAdding] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const [task, entries] = await Promise.all([fetchTask(taskId), fetchActivity(taskId).catch(() => [])]);
      if (seq !== loadSeq.current) return;
      setDetail(task);
      setActivity(entries);
      setLoadState('ready');
    } catch (err) {
      if (seq !== loadSeq.current) return;
      const code = (err as { response?: { status?: number } })?.response?.status;
      setLoadState(code === 404 || code === 403 || code === 400 ? 'missing' : 'error');
    }
  }, [taskId]);

  useEffect(() => {
    setDetail(null);
    setActivity([]);
    setLoadState('loading');
    setAdding(false);
    void load();
  }, [load]);

  // The list refreshed with a newer copy (an edit, or someone else's change): fetch the details again.
  const listedStamp = listed?.updatedAt;
  useEffect(() => {
    if (listedStamp && detail?.updatedAt && listedStamp !== detail.updatedAt) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listedStamp]);

  const { run, busyId } = useTaskAction({ afterChange: load, onDeleted: () => navigate(backTo, { replace: true }) });
  const task = detail ?? listed ?? null;

  const back = <Link to={backTo} className="sa-back">← {backLabel}</Link>;

  if (!task) {
    return (
      <>
        {back}
        <section className="sa-card sa-pad" style={{ marginTop: 10 }}>
          {loadState === 'missing' ? (
            <>
              <h1 className="sa-serif" style={{ fontSize: 22 }}>This task isn't available</h1>
              <p className="sa-hint" style={{ marginTop: 6 }}>It may have been deleted, or it belongs to someone else.</p>
            </>
          ) : loadState === 'error' ? (
            <div role="alert">
              <h1 className="sa-serif" style={{ fontSize: 22 }}>We couldn't load this task</h1>
              <p className="sa-hint" style={{ margin: '6px 0 12px' }}>Check your connection and try again.</p>
              <button type="button" className="sa-btn is-sm" onClick={() => { setLoadState('loading'); void load(); }}>Try again</button>
            </div>
          ) : (
            <p className="sa-loading" role="status">Loading task…</p>
          )}
        </section>
      </>
    );
  }

  const state = stateOf(task);
  const step = stepOf(state);
  const mine = task.assigneeId === me;
  const involved = mine || task.supporterId === me;
  const reviewer = reviewerName(org, task.assigneeId);
  const decider = nameOf(org, task.approvedById) || reviewer;
  const actions = pageActions(task, me, reviewer);
  const verifiable = canVerify(task, people, me, role);
  const ownerFirst = (task.assignee?.name || nameOf(org, task.assigneeId) || 'They').split(' ')[0];
  const canAlert = role !== 'member' && !mine && !verifiable && Boolean(task.assigneeId);
  const supporting = !mine && task.supporterId === me && !verifiable && !canAlert;
  const canAddEvidence = involved && state !== 'verified' && state !== 'cancelled';
  const attachments = (task.attachments || []) as Attachment[];
  const comments = (task.comments || []) as TaskComment[];
  const kr = task.krImpacts?.find((i) => i.okrKeyResult)?.okrKeyResult;
  const owner = task.assignee?.name || task.assignee?.email || nameOf(org, task.assigneeId);
  const helper = task.supporter?.name || task.supporter?.email || nameOf(org, task.supporterId);
  const done = doneDayOf(task);
  const due = dueDayOf(task);
  const waitingOn = verifierOf(people, task.assigneeId);
  let alertHint = `Only ${ownerFirst} can change the status of their own task.`;
  if (state === 'submitted') alertHint = `Waiting for ${waitingOn.id ? waitingOn.name : 'the admin'} to verify. Only they can verify it.`;
  else if (isOverdue(task, today) && due) alertHint = `Overdue since ${dateLabel(due)}.`;
  const lines = activity
    .map((entry) => ({ entry, line: activityLine(entry, { me, assigneeId: task.assigneeId, comments }) }))
    .filter((x): x is { entry: ActivityEntry; line: NonNullable<ReturnType<typeof activityLine>> } => x.line !== null);

  return (
    <>
      {back}
      <div className="sa-task-cols">
        <section className="sa-card sa-task-main" aria-labelledby="task-title">
          <div className="sa-task-flags">
            <span className={`sa-pill is-${state}`}>{PILL_LABEL[state]}</span>
            {isOverdue(task, today) && <span className="sa-overdue">Overdue</span>}
            {task.loggedAfterFact && <span className="sa-hint">Logged after the fact</span>}
          </div>
          <h1 id="task-title" className="sa-serif sa-task-title">{task.title}</h1>
          {state !== 'cancelled' && (
            <ol aria-label="Progress" className="sa-steps">
              {STEPS.map((label, index) => (
                <li key={label} className={index <= step ? 'is-done' : ''} aria-current={index === step ? 'step' : undefined}>
                  <span aria-hidden />
                  <span>{index === 1 && state === 'hold' ? 'On hold' : label}</span>
                </li>
              ))}
            </ol>
          )}
          {state === 'returned' && (
            <div className="sa-note is-returned" style={{ marginTop: 16 }}>
              <strong>Returned by {decider}:</strong> {task.approvalNotes || 'Make the changes, then resubmit it.'}
            </div>
          )}
          {state === 'verified' && task.approvalNotes && (
            <div className="sa-note is-ok" style={{ marginTop: 16 }}><strong>Note from {decider}:</strong> {task.approvalNotes}</div>
          )}

          <h2 className="sa-serif sa-task-h2">Description</h2>
          <p className="sa-task-desc">{task.description?.trim() || 'No description yet.'}</p>

          <h2 className="sa-serif sa-task-h2">Evidence <span className="sa-mono">{attachments.length}</span></h2>
          {attachments.length > 0 && (
            <ul className="sa-evidence">
              {attachments.map((a) => {
                const href = evidenceHref(a, api.defaults.baseURL || '');
                const name = evidenceName(a);
                return (
                  <li key={a.id}>
                    {a.createdAt && <span className="sa-mono">{shortDate(a.createdAt)}</span>}
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">{name}<span className="visually-hidden"> (opens in a new tab)</span></a>
                    ) : <span>{name}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {canAddEvidence && !adding && (
            <button type="button" className="sa-dashed" onClick={() => setAdding(true)}>+ Attach a file or link</button>
          )}
          {canAddEvidence && adding && (
            <EvidenceAdder
              taskId={task.id} onClose={() => setAdding(false)}
              onAdded={async (message) => { setAdding(false); toast(message); await load(); }}
            />
          )}
          <p className="sa-hint" style={{ marginTop: 6 }}>
            {mine
              ? `Evidence is shown to ${reviewer} when they verify this task, and can be reused in your self-review.`
              : `Attached by ${owner || 'the owner'}.`}
          </p>

          <h2 className="sa-serif sa-task-h2">Activity</h2>
          {lines.length === 0 ? (
            <p className="sa-hint">{task.createdAt ? `Created ${shortDate(task.createdAt)}.` : 'Nothing yet.'}</p>
          ) : lines.map(({ entry, line }) => (
            <div key={entry.id} className="sa-log">
              <span className="sa-mono">{shortDate(entry.createdAt)}</span>
              <span>{line.text}{line.quote && <q>{line.quote}</q>}</span>
            </div>
          ))}
          {state !== 'cancelled' && <CommentBox taskId={task.id} onPosted={async () => { toast('Comment posted. Everyone on the task is notified.'); await load(); }} />}
        </section>

        <aside className="sa-task-side">
          {(verifiable || canAlert || supporting) && (
            <section className="sa-card sa-actions-card" aria-label="Lead actions">
              {verifiable && (compose ? (
                <VerifyComposer task={task} ownerFirst={ownerFirst} kind={compose} rows={3} onCancel={() => setCompose(null)} onDone={async () => { setCompose(null); await load(); }} />
              ) : (
                <>
                  <div className="sa-action">
                    <button type="button" className="sa-btn is-block is-ok" onClick={() => setCompose('verify')}>Verify</button>
                    <p className="sa-hint">{ownerFirst} finished this{done ? ` on ${dateLabel(done)}` : ''}. Check the description and evidence first.</p>
                  </div>
                  <div className="sa-action">
                    <button type="button" className="sa-btn is-block is-danger-outline" onClick={() => setCompose('return')}>Return with comment</button>
                    <p className="sa-hint">Sends it back to {ownerFirst} with your comment.</p>
                  </div>
                </>
              ))}
              {canAlert && state === 'verified' && (
                <div className="sa-action">
                  <button type="button" className="sa-btn is-block is-ok-soft" disabled>Verified</button>
                  <p className="sa-hint">Verified by {decider}. It counts towards {ownerFirst}’s OKR and appraisal.</p>
                </div>
              )}
              {supporting && (
                <div className="sa-action">
                  <button type="button" className="sa-btn is-block" onClick={() => document.getElementById('task-comment')?.focus()}>Add a comment below</button>
                  <p className="sa-hint">You’re supporting {owner || ownerFirst}. Only they can change the status.</p>
                </div>
              )}
              {canAlert && state !== 'verified' && (
                <div className="sa-action">
                  <button
                    type="button" className="sa-btn is-block"
                    onClick={() => setAlert({
                      toName: owner || ownerFirst, targets: [{ type: 'INDIVIDUAL', id: task.assigneeId as string }], link: `/tasks/${task.id}`,
                      text: isOverdue(task, today) ? ALERT_PRESETS[0].text : undefined,
                    })}
                  >
                    Send alert to {ownerFirst}
                  </button>
                  <p className="sa-hint">{alertHint}</p>
                </div>
              )}
            </section>
          )}
          {actions.length > 0 && (
            <section className="sa-card sa-actions-card" aria-label="Actions">
              {actions.map((a) => (
                <div key={a.action} className="sa-action">
                  <button
                    type="button" className={`sa-btn is-block${a.tone === 'primary' ? ' is-accent' : ''}`}
                    disabled={busyId === task.id} onClick={() => void run(task, a.action)}
                  >
                    {a.label}
                  </button>
                  <p className="sa-hint">{a.hint}</p>
                </div>
              ))}
            </section>
          )}
          <dl className="sa-card sa-facts">
            <div><dt>Owner</dt><dd>{owner || '—'}</dd></div>
            <div><dt>Supported by</dt><dd>{helper || 'No one'}</dd></div>
            {done ? (
              <div><dt>Completed</dt><dd>{dateLabel(done)}</dd></div>
            ) : (
              <div><dt>Due date</dt><dd>{due ? dateLabel(due) : 'No due date'}</dd></div>
            )}
            <div><dt>Priority</dt><dd>{priorityOf(task)}</dd></div>
            <div><dt>Verified by</dt><dd>{state === 'verified' ? decider : waitingOn.id ? waitingOn.name : `${org?.name || 'Your organisation'} (admin)`}</dd></div>
            <div>
              <dt>OKR contribution</dt>
              <dd>{kr ? kr.title : 'General (not attached to any OKR)'}</dd>
              <dd className="sa-hint">{kr ? `Part of “${kr.okr?.title || 'an OKR'}”. Verified, it moves this key result.` : 'Not linked to an OKR, so it won’t move a goal.'}</dd>
            </div>
          </dl>
        </aside>
      </div>
      {alert && <AlertModal request={alert} onClose={() => setAlert(null)} />}
    </>
  );
}

function CommentBox({ taskId, onPosted }: { taskId: string; onPosted: () => Promise<void> }) {
  const id = 'task-comment';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const post = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setError('Write a comment first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await addComment(taskId, text);
      setText('');
      await onPosted();
    } catch (err) {
      setError(errorText(err, "Your comment didn't post. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={post} noValidate>
      <label htmlFor={id} className="sa-label" style={{ margin: '14px 0 6px' }}>Add a comment</label>
      <div className="sa-inline">
        <input id={id} type="text" className="sa-input" value={text} maxLength={2000} placeholder="Write an update…" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="sa-btn is-sm" disabled={busy}>{busy ? 'Posting…' : 'Post'}</button>
      </div>
      {error && <p className="sa-form-error" role="alert">{error}</p>}
      <p className="sa-hint" style={{ marginTop: 6 }}>Comments are visible to the owner, supporters and whoever verifies the task.</p>
    </form>
  );
}

function EvidenceAdder({ taskId, onClose, onAdded }: { taskId: string; onClose: () => void; onAdded: (message: string) => Promise<void> }) {
  const ids = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(`Uploading ${file.name}…`);
    setError('');
    try {
      await uploadEvidence(taskId, file);
      await onAdded(`Added ${file.name}.`);
    } catch (err) {
      setError(errorText(err, "That file didn't upload. Try again."));
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const addLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!url.trim()) {
      setError('Paste the link first.');
      return;
    }
    setBusy('Adding link…');
    setError('');
    try {
      await addEvidenceLink(taskId, url.trim());
      await onAdded('Link added.');
    } catch (err) {
      setError(errorText(err, "That link didn't save. Try again."));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="sa-adder">
      <div className="sa-adder-head">
        <p>Attach a file or link</p>
        <button type="button" className="sa-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <input
        ref={fileRef} id={`${ids}-file`} type="file" accept={UPLOAD_ACCEPT} className="visually-hidden"
        onChange={(e) => void upload(e.target.files?.[0])} disabled={Boolean(busy)}
      />
      <div>
        <label htmlFor={`${ids}-file`} className="sa-btn is-sm">Upload a file</label>
        <p className="sa-hint" style={{ marginTop: 6 }}>PDF, Word, text or image, up to 5 MB.</p>
      </div>
      <form onSubmit={addLink} noValidate className="sa-inline">
        <label htmlFor={`${ids}-url`} className="visually-hidden">Link</label>
        <input id={`${ids}-url`} className="sa-input" type="url" inputMode="url" placeholder="Or paste a link (https://…)" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" />
        <button type="submit" className="sa-btn is-sm is-dark" disabled={Boolean(busy)}>Add link</button>
      </form>
      {busy && <p className="sa-hint" role="status">{busy}</p>}
      {error && <p className="sa-form-error" role="alert">{error}</p>}
    </div>
  );
}
