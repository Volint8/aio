import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { BackIcon, CloseIcon, FileIcon } from '../icons';
import { firstNameOf } from '../format';
import {
  daysOverdue, dueDayOf, STATE_LABEL, stateOf, type ServerTask, type TaskState,
} from '../taskModel';
import { primaryAction, quickActions, type QuickAction } from '../taskActions';
import {
  activityLine, evidenceHref, evidenceName, nameOf, reviewerFirstName, reviewerText, shortDate, uploadProblem,
  UPLOAD_ACCEPT, type ActivityEntry, type Attachment, type TaskComment,
} from '../taskDetailModel';
import {
  addComment, addEvidenceLink, deleteTask, duplicateTask, errorText, fetchActivity, fetchTask, setTaskDue, setTaskStatus,
  submitTask, uploadEvidence,
} from '../taskApi';
import { addDays, dayLabel, nextWeekDay } from '../week';
import TaskMenu from './TaskMenu';
import { trapFocus } from '../dialog';

type Props = {
  taskId: string;
  /** "page": the whole screen (phones, tablets). "aside": next to the list on wide screens. */
  variant: 'page' | 'aside';
  /** Where the back link goes (page variant). */
  backTo: string;
  /** Called when the task no longer exists here (deleted), so the list can move on. */
  onGone?: () => void;
};

const STEPS = ['To do', 'In progress', 'Submitted', 'Verified'];
const stepOf = (state: TaskState) => (state === 'todo' ? 0 : state === 'submitted' ? 2 : state === 'verified' ? 3 : 1);
const stepLabel = (state: TaskState, index: number) =>
  index === 1 && (state === 'returned' || state === 'hold') ? STATE_LABEL[state] : STEPS[index];

const PRIORITY: Record<string, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };

function dueLine(task: ServerTask, today: string): ReactNode {
  const due = dueDayOf(task);
  if (!due) return 'No due day';
  const label = dayLabel(due);
  const overdue = daysOverdue(task, today);
  if (overdue > 0) return <><span>{label}</span> <span className="is-overdue">· {overdue === 1 ? '1 day' : `${overdue} days`} overdue</span></>;
  if (due === today) return `Today, ${label}`;
  if (due === addDays(today, 1)) return `Tomorrow, ${label}`;
  return label;
}

type LoadState = 'loading' | 'ready' | 'missing' | 'error';

export default function TaskDetail({ taskId, variant, backTo, onGone }: Props) {
  const { user } = useAuth();
  const { org, tasks, today, refreshTasks, toast } = useStaff();
  const navigate = useNavigate();
  const me = user?.id || '';
  const headingId = useId();
  const listed = tasks.find((t) => t.id === taskId);

  const [detail, setDetail] = useState<ServerTask | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [addingEvidence, setAddingEvidence] = useState(false);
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

  // A different task: start clean.
  useEffect(() => {
    setDetail(null);
    setActivity([]);
    setLoadState('loading');
    setActionError('');
    setSubmitting(false);
    setCommenting(false);
    setAddingEvidence(false);
    void load();
  }, [load]);

  // Someone else changed it (the list refreshed with a newer copy): fetch the details again.
  const listedStamp = listed?.updatedAt;
  useEffect(() => {
    if (listedStamp && detail?.updatedAt && listedStamp !== detail.updatedAt) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listedStamp]);

  const task = detail ?? listed ?? null;

  const afterChange = async () => {
    await Promise.all([refreshTasks(), load()]);
  };

  const run = async (label: string, work: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await work();
      if (done) toast(done);
      await afterChange();
    } catch (err) {
      setActionError(errorText(err, `${label} didn't work. Check your connection and try again.`));
    } finally {
      setBusy(false);
    }
  };

  const reviewerName = task ? reviewerFirstName(org, task.assigneeId) : 'your team lead';

  const onAction = (action: QuickAction) => {
    if (!task) return;
    switch (action) {
      case 'start':
        return run('Starting', () => setTaskStatus(task.id, 'IN_PROGRESS'), 'Started. It’s now in progress.');
      case 'resume':
        return run('Resuming', () => setTaskStatus(task.id, 'IN_PROGRESS'), 'Back in progress.');
      case 'not-started':
        return run('Moving it', () => setTaskStatus(task.id, 'CREATED'), 'Moved back to To do.');
      case 'withdraw':
        return run('Withdrawing', () => setTaskStatus(task.id, 'IN_PROGRESS'), 'Withdrawn from review. It’s back in progress.');
      case 'hold':
        return run('Putting it on hold', () => setTaskStatus(task.id, 'ON_HOLD'), 'Put on hold. Resume it any time.');
      case 'next-week': {
        const day = nextWeekDay(dueDayOf(task), today);
        return run('Moving it', () => setTaskDue(task.id, day), `Moved to ${dayLabel(day)}.`);
      }
      case 'submit':
        setSubmitting(true);
        return;
      case 'edit':
        navigate(`/tasks/${task.id}/edit`, { state: { from: `/tasks/${task.id}` } });
        return;
      case 'duplicate':
        return run('Duplicating', async () => {
          const copy = await duplicateTask(task.id);
          await refreshTasks();
          if (copy?.id) navigate(`/tasks/${copy.id}`, { replace: variant === 'aside' });
        }, 'Duplicated. You’re looking at the copy.');
      case 'delete':
        return run('Deleting', async () => {
          await deleteTask(task.id);
          await refreshTasks();
          onGone?.();
          navigate(backTo, { replace: true });
        }, 'Task deleted.');
    }
  };

  if (!task) {
    if (loadState === 'missing') {
      return (
        <Shell variant={variant} backTo={backTo} headingId={headingId}>
          <div className="sa-detail-empty">
            <h1 id={headingId}>This task isn't available</h1>
            <p>It may have been deleted, or it belongs to someone else.</p>
            <Link className="sa-btn" to="/tasks">Go to my tasks</Link>
          </div>
        </Shell>
      );
    }
    if (loadState === 'error') {
      return (
        <Shell variant={variant} backTo={backTo} headingId={headingId}>
          <div className="sa-detail-empty" role="alert">
            <h1 id={headingId}>We couldn't load this task</h1>
            <p>Check your connection and try again.</p>
            <button type="button" className="sa-btn" onClick={() => { setLoadState('loading'); void load(); }}>Try again</button>
          </div>
        </Shell>
      );
    }
    return (
      <Shell variant={variant} backTo={backTo} headingId={headingId}>
        <p className="sa-loading" role="status">Loading task…</p>
      </Shell>
    );
  }

  const state = stateOf(task);
  const step = stepOf(state);
  const actions = quickActions(task, me, today);
  const primary = primaryAction(task, me);
  const canComment = state !== 'cancelled';
  const canAddEvidence = state !== 'verified' && state !== 'cancelled';
  const impact = (task.krImpacts || []).find((i) => i.okrKeyResult);
  const goal = impact?.okrKeyResult?.okr?.title;
  const keyResult = impact?.okrKeyResult?.title;
  const attachments = (task.attachments || []) as Attachment[];
  const comments = (task.comments || []) as TaskComment[];
  const priority = (task.priority || 'LOW').toUpperCase();
  const assigneeName = task.assignee?.name || task.assignee?.email || nameOf(org, task.assigneeId);
  const supporterName = task.supporter?.name || task.supporter?.email || nameOf(org, task.supporterId);
  const deciderName = firstNameOf(nameOf(org, task.approvedById)) || reviewerName;
  const lines = activity
    .map((entry) => ({ entry, line: activityLine(entry, { me, assigneeId: task.assigneeId, comments }) }))
    .filter((item): item is { entry: ActivityEntry; line: NonNullable<ReturnType<typeof activityLine>> } => item.line !== null);

  const menu = <TaskMenu actions={actions} taskTitle={task.title} busy={busy} onPick={onAction} />;

  return (
    <Shell variant={variant} backTo={backTo} headingId={headingId} menu={menu}>
      <div className="sa-detail-top">
        <span className={`sa-pill is-${state}`}>{STATE_LABEL[state]}</span>
        {task.loggedAfterFact && <span className="sa-pill is-logged">Logged after the fact</span>}
      </div>
      <h1 id={headingId} className="sa-detail-title">{task.title}</h1>

      {state !== 'cancelled' && (
        <ol className="sa-steps" aria-label="Progress">
          {STEPS.map((_, index) => (
            <li key={index} className={index <= step ? 'is-done' : ''} aria-current={index === step ? 'step' : undefined}>
              <span className="sa-step-bar" aria-hidden />
              <span className="sa-step-label">{stepLabel(state, index)}</span>
            </li>
          ))}
        </ol>
      )}

      {state === 'returned' && (
        <div className="sa-banner is-returned">
          <strong>{deciderName} returned this.</strong>
          {task.approvalNotes ? <> “{task.approvalNotes}”</> : ' Make the changes, then submit it again.'}
        </div>
      )}
      {state === 'submitted' && (
        <div className="sa-banner is-submitted">
          Waiting for {reviewerName} to review it. You'll get a notification when it's verified or returned.
        </div>
      )}
      {state === 'verified' && (
        <div className="sa-banner is-verified">
          Verified by {deciderName}{task.approvedAt ? ` on ${shortDate(task.approvedAt)}` : ''}.
          {task.approvalNotes ? <> “{task.approvalNotes}”</> : null}
        </div>
      )}
      {state === 'hold' && <div className="sa-banner">On hold. Resume it when you're ready to pick it up again.</div>}

      <dl className="sa-facts">
        {task.loggedAfterFact && task.completedAt ? (
          <div><dt>Done on</dt><dd>{dayLabel(task.completedAt.slice(0, 10))}</dd></div>
        ) : (
          <div><dt>Due</dt><dd>{dueLine(task, today)}</dd></div>
        )}
        <div>
          <dt>Priority</dt>
          <dd>{priority === 'HIGH' && <span className="sa-dot-high" aria-hidden>● </span>}{PRIORITY[priority] || 'Low'}</dd>
        </div>
        <div className="is-stacked">
          <dt>Contributes to</dt>
          {goal ? (
            <>
              <dd>{goal}</dd>
              {keyResult && <dd className="sa-facts-sub">Key result: {keyResult}</dd>}
            </>
          ) : (
            <dd className="sa-facts-none">Not linked to a goal{actions.includes('edit') ? ' · link one with Edit task' : ''}</dd>
          )}
        </div>
        {task.assigneeId !== me && assigneeName && <div><dt>Assigned to</dt><dd>{assigneeName}</dd></div>}
        {supporterName && <div><dt>Supported by</dt><dd>{task.supporterId === me ? 'You' : supporterName}</dd></div>}
        <div><dt>Reviewer</dt><dd>{reviewerText(org, task)}</dd></div>
      </dl>

      {task.description?.trim() && (
        <section className="sa-detail-section" aria-labelledby={`${headingId}-details`}>
          <h2 id={`${headingId}-details`}>Details</h2>
          <p className="sa-detail-text">{task.description}</p>
        </section>
      )}

      <section className="sa-detail-section" aria-labelledby={`${headingId}-evidence`}>
        <h2 id={`${headingId}-evidence`}>Evidence <span className="sa-mono sa-count-soft">{attachments.length}</span></h2>
        {attachments.length === 0 && !canAddEvidence && <p className="sa-help">No evidence was added.</p>}
        {attachments.length > 0 && (
          <ul className="sa-evidence">
            {attachments.map((attachment) => {
              const href = evidenceHref(attachment, api.defaults.baseURL || '');
              const name = evidenceName(attachment);
              return (
                <li key={attachment.id}>
                  <FileIcon />
                  <span className="sa-evidence-text">
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">{name}<span className="visually-hidden"> (opens in a new tab)</span></a>
                    ) : (
                      <span>{name}</span>
                    )}
                    {attachment.createdAt && <span className="sa-evidence-sub">Added {shortDate(attachment.createdAt)}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {canAddEvidence && (addingEvidence ? (
          <EvidenceAdder
            taskId={task.id}
            onClose={() => setAddingEvidence(false)}
            onAdded={async (message) => {
              setAddingEvidence(false);
              toast(message);
              await afterChange();
            }}
          />
        ) : (
          <button type="button" className="sa-add-evidence" onClick={() => setAddingEvidence(true)}>+ Add a file or link</button>
        ))}
      </section>

      <section className="sa-detail-section" aria-labelledby={`${headingId}-activity`}>
        <h2 id={`${headingId}-activity`}>Activity</h2>
        {commenting && (
          <CommentBox
            taskId={task.id}
            onClose={() => setCommenting(false)}
            onPosted={async () => {
              setCommenting(false);
              toast('Comment posted.');
              await afterChange();
            }}
          />
        )}
        {lines.length === 0 ? (
          <p className="sa-help">{task.createdAt ? `Created ${shortDate(task.createdAt)}.` : 'Nothing yet.'}</p>
        ) : (
          <ul className="sa-activity">
            {lines.map(({ entry, line }) => (
              <li key={entry.id}>
                <span className="sa-mono sa-activity-date">{shortDate(entry.createdAt)}</span>
                <span>
                  {line.text}
                  {line.quote && <span className="sa-activity-quote">“{line.quote}”</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {actionError && <p className="sa-form-error" role="alert">{actionError}</p>}

      {(canComment || primary) && (
        <div className={`sa-detail-bar${variant === 'page' ? ' is-page' : ''}`}>
          {canComment && (
            <button type="button" className="sa-btn" onClick={() => setCommenting(true)} disabled={commenting}>Comment</button>
          )}
          {primary && (
            <button type="button" className="sa-btn is-primary sa-grow" disabled={busy} onClick={() => onAction(primary.action)}>
              {busy ? 'Saving…' : primary.label}
            </button>
          )}
        </div>
      )}

      {submitting && (
        <SubmitDialog
          task={task}
          reviewerName={reviewerName}
          onCancel={() => setSubmitting(false)}
          onAddEvidence={() => {
            setSubmitting(false);
            setAddingEvidence(true);
          }}
          onSubmitted={async () => {
            setSubmitting(false);
            toast(`Sent to ${reviewerName} for review.`);
            await afterChange();
          }}
        />
      )}
    </Shell>
  );
}

function Shell({ variant, backTo, headingId, menu, children }: {
  variant: Props['variant']; backTo: string; headingId: string; menu?: ReactNode; children: ReactNode;
}) {
  return (
    <article className={`sa-detail is-${variant}`} aria-labelledby={headingId}>
      <div className="sa-detail-head">
        {variant === 'page' ? (
          <Link to={backTo} className="sa-back"><BackIcon /> Tasks</Link>
        ) : <span />}
        {menu}
      </div>
      {children}
    </article>
  );
}

function CommentBox({ taskId, onClose, onPosted }: { taskId: string; onClose: () => void; onPosted: () => Promise<void> }) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    ref.current?.focus();
    ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);
  const post = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setError('Write your comment first.');
      ref.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await addComment(taskId, text);
      await onPosted();
    } catch (err) {
      setError(errorText(err, "Your comment didn't post. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="sa-inline-form" onSubmit={post}>
      <label htmlFor={id} className="sa-label">Comment</label>
      <textarea
        id={id} ref={ref} className="sa-input sa-textarea" rows={3} maxLength={2000} value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      />
      {error && <p className="sa-form-error" role="alert">{error}</p>}
      <div className="sa-inline-actions">
        <button type="button" className="sa-btn is-small" onClick={onClose}>Cancel</button>
        <button type="submit" className="sa-btn is-small is-dark" disabled={busy}>{busy ? 'Posting…' : 'Post comment'}</button>
      </div>
    </form>
  );
}

function EvidenceAdder({ taskId, onClose, onAdded }: { taskId: string; onClose: () => void; onAdded: (message: string) => Promise<void> }) {
  const ids = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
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
      await addEvidenceLink(taskId, url, name);
      await onAdded('Link added.');
    } catch (err) {
      setError(errorText(err, "That link didn't save. Try again."));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="sa-inline-form sa-evidence-adder">
      <div className="sa-evidence-adder-head">
        <p className="sa-label">Add evidence</p>
        <button type="button" className="sa-iconbtn is-small" aria-label="Close" onClick={onClose}><CloseIcon size={18} /></button>
      </div>
      <input
        ref={fileRef} id={`${ids}-file`} type="file" accept={UPLOAD_ACCEPT} className="visually-hidden"
        onChange={(e) => void upload(e.target.files?.[0])} disabled={Boolean(busy)}
      />
      <label htmlFor={`${ids}-file`} className={`sa-btn sa-file-btn${busy ? ' is-disabled' : ''}`}>Upload a file</label>
      <p className="sa-help">PDF, Word, text or image, up to 5 MB.</p>
      <form onSubmit={addLink} className="sa-link-form" noValidate>
        <label htmlFor={`${ids}-url`} className="sa-label">Or add a link</label>
        <input
          id={`${ids}-url`} className="sa-input" type="url" inputMode="url" placeholder="https://" value={url}
          onChange={(e) => setUrl(e.target.value)} autoComplete="off"
        />
        <label htmlFor={`${ids}-name`} className="sa-label">Name <span className="sa-optional">(optional)</span></label>
        <input id={`${ids}-name`} className="sa-input" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="e.g. Final checklist" />
        <button type="submit" className="sa-btn is-small is-dark" disabled={Boolean(busy)}>Add link</button>
      </form>
      {busy && <p className="sa-help" role="status">{busy}</p>}
      {error && <p className="sa-form-error" role="alert">{error}</p>}
    </div>
  );
}

function SubmitDialog({ task, reviewerName, onCancel, onAddEvidence, onSubmitted }: {
  task: ServerTask;
  reviewerName: string;
  onCancel: () => void;
  onAddEvidence: () => void;
  onSubmitted: () => Promise<void>;
}) {
  const ids = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const evidence = (task.attachments || []).length;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await submitTask(task.id, note);
      await onSubmitted();
    } catch (err) {
      setError(errorText(err, "It didn't send. Check your connection and try again."));
      setBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    trapFocus(dialogRef.current, event);
  };

  return (
    <div className="sa-modal" onKeyDown={onKeyDown}>
      <div className="sa-modal-backdrop" aria-hidden onClick={onCancel} />
      <div ref={dialogRef} className="sa-modal-card" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`}>
        <h2 id={`${ids}-title`}>Submit for review</h2>
        <p className="sa-lede">{reviewerName === 'your team lead' ? 'Your team lead' : reviewerName} will check it, then verify it or send it back with a note.</p>
        {evidence === 0 && (
          <p className="sa-tip">
            No evidence yet. A file or link makes it quicker to verify.{' '}
            <button type="button" className="sa-linkbtn is-inline" onClick={onAddEvidence}>Add evidence first</button>
          </p>
        )}
        <form onSubmit={submit}>
          <label htmlFor={`${ids}-note`} className="sa-label">Anything {reviewerName === 'your team lead' ? 'your reviewer' : reviewerName} should know? <span className="sa-optional">(optional)</span></label>
          <textarea id={`${ids}-note`} ref={ref} className="sa-input sa-textarea" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <p className="sa-form-error" role="alert">{error}</p>}
          <div className="sa-modal-actions">
            <button type="button" className="sa-btn" onClick={onCancel}>Not yet</button>
            <button type="submit" className="sa-btn is-primary" disabled={busy}>{busy ? 'Sending…' : 'Submit for review'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
