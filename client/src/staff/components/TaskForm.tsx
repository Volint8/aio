import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { dueDayOf, stateOf } from '../taskModel';
import {
  addEvidenceLink, createTask, errorText, linkKeyResult, setTaskStatus, submitTask, updateTask, uploadEvidence, type TaskPatch,
} from '../taskApi';
import { outsideGoalPeriod, useMyGoals } from '../useMyGoals';
import { helpersFor, reviewerName, uploadProblem, UPLOAD_ACCEPT } from '../taskDetailModel';
import { addDays, dateLabel } from '../week';
import { trapFocus } from '../dialog';
import {
  loadTemplates, saveTemplates, smartFill, STARTERS, writeDescription, type Filled, type FormStatus, type Template,
} from '../taskAssist';
import type { TaskFormRequest } from '../taskFormContext';
import { fetchOkrBoard, useLoad, verifyTask, type OkrBoard } from '../lead/leadApi';
import { lookedAfter, peopleOf, verifierOf } from '../lead/leadModel';

const NO_BOARD: OkrBoard = { cycle: null, objectives: [] };

type Priority = 'High' | 'Medium' | 'Low';
type Pending = { kind: 'file'; file: File } | { kind: 'link'; url: string };
type Suggested = Partial<Filled['suggested']>;
const MAX_TITLE = 200;
const toServerPriority = (p: Priority) => p.toUpperCase() as 'HIGH' | 'MEDIUM' | 'LOW';
const fromServerPriority = (p: string | null | undefined): Priority => {
  const v = (p || 'MEDIUM').toUpperCase();
  return v === 'HIGH' ? 'High' : v === 'LOW' ? 'Low' : 'Medium';
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const Sparkle = ({ size = 16 }: { size?: number }) => (
  <svg className="sa-sparkle" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></svg>
);
const Sug = ({ on }: { on?: boolean }) => (on ? <span className="sa-sug">SUGGESTED</span> : null);

/**
 * "Create New Task" and "Edit Task", as one dialog over the current screen (full screen on phones).
 * Status Done logs work that's already finished: it goes straight for verification, and a past date
 * marks it as logged after the fact.
 */
export default function TaskForm({ request, onClose }: { request: TaskFormRequest; onClose: () => void }) {
  const task = request.mode === 'edit' ? request.task : null;
  const editing = Boolean(task);
  const { user } = useAuth();
  const { org, role, today, refreshTasks, toast } = useStaff();
  const me = user?.id || '';
  const ids = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  // A team lead or admin can assign a new task to someone they look after. It's theirs from then on.
  const people = useMemo(() => peopleOf(org), [org]);
  const mine = useMemo(() => (request.mode === 'create' && role !== 'member' ? lookedAfter(people, me, role) : []), [people, me, role, request.mode]);
  const presetOwner = request.mode === 'create' && request.assignee && request.assignee.id !== me ? request.assignee.id : '';
  const [ownerPick, setOwnerPick] = useState(presetOwner);
  const pickable = mine.some((p) => p.id === ownerPick);
  const otherPerson = ownerPick ? people.find((p) => p.id === ownerPick) : undefined;
  const other = ownerPick
    ? { id: ownerPick, name: otherPerson?.name || (request.mode === 'create' && request.assignee?.name) || 'Them' }
    : null;
  const otherFirst = other ? other.name.split(' ')[0] : '';
  const owner = other?.id || me;
  const ownGoals = useMyGoals(org?.id, other ? undefined : me, today);
  const board = useLoad(other ? fetchOkrBoard : null, org?.id, NO_BOARD, other?.id || '');
  const theirKrs = useMemo(() => board.data.objectives.flatMap((o) => o.keyResults
    .filter((k) => k.assignee?.id === other?.id)
    .map((k) => ({ id: k.id, title: k.title, goal: k.objective || o.title, start: o.periodStart.slice(0, 10), end: o.periodEnd.slice(0, 10) }))), [board.data, other?.id]);
  const keyResults = other ? theirKrs : ownGoals.keyResults;
  const goalsLoaded = other ? board.loaded : ownGoals.loaded;
  const helpers = helpersFor(org, owner);
  const reviewer = reviewerName(org, owner);
  const myVerifierOf = verifierOf(people, me);
  const myVerifier = myVerifierOf.id ? myVerifierOf.name : 'your admin';

  const initialKr = task?.krImpacts?.find((i) => i.okrKeyResult)?.okrKeyResult?.id || '';
  const initial = useMemo(() => {
    if (task) {
      const state = stateOf(task);
      return {
        title: task.title, desc: task.description || '', status: (state === 'todo' ? 'todo' : 'progress') as FormStatus,
        date: dueDayOf(task) || '', priority: fromServerPriority(task.priority), helperId: task.supporterId || '', krId: initialKr,
      };
    }
    const preset = request.mode === 'create' ? request : { keyResultId: '', status: '' as FormStatus, date: '' };
    return {
      title: '', desc: '', status: (preset.status || '') as FormStatus, date: preset.date || '', priority: 'Medium' as Priority,
      helperId: '', krId: preset.keyResultId || '',
    };
  }, [task, initialKr, request]);

  const [quick, setQuick] = useState('');
  const [title, setTitle] = useState(initial.title);
  const [desc, setDesc] = useState(initial.desc);
  const [status, setStatus] = useState<FormStatus>(initial.status);
  const [date, setDate] = useState(initial.date);
  const [priority, setPriority] = useState<Priority>(initial.priority);
  const [helperId, setHelperId] = useState(initial.helperId);
  const [krId, setKrId] = useState(initial.krId);
  const [sug, setSug] = useState<Suggested>({});
  const [filled, setFilled] = useState(0);
  const [createMore, setCreateMore] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [adding, setAdding] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<Template[]>(() => loadTemplates(me));
  const [naming, setNaming] = useState(false);
  const [tplName, setTplName] = useState('');

  const done = status === 'done';
  const kr = keyResults.find((k) => k.id === krId);
  const krOptions = keyResults.map((k) => ({ id: k.id, title: k.title, goal: k.goal }));
  // A goal linked before but no longer open to this person: keep it listed so editing doesn't drop it silently.
  const missingKr = initialKr && goalsLoaded && !keyResults.some((k) => k.id === initialKr)
    ? task?.krImpacts?.find((i) => i.okrKeyResult?.id === initialKr)?.okrKeyResult
    : null;
  const helperName = helpers.find((h) => h.id === helperId)?.name || '';
  const earliestDone = addDays(today, -365);

  // A new task asks before closing only if something was typed or attached; settings kept by Create more don't count.
  const dirty = editing
    ? title !== initial.title || desc !== initial.desc || status !== initial.status || date !== initial.date
      || priority !== initial.priority || helperId !== initial.helperId || krId !== initial.krId
    : quick.trim() !== '' || title.trim() !== '' || desc.trim() !== '' || pending.length > 0;

  useEffect(() => {
    firstRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const requestClose = () => {
    if (busy) return;
    if (dirty && !window.confirm(editing ? 'Discard your changes?' : 'Discard this task?')) return;
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
      return;
    }
    trapFocus(dialogRef.current, event);
  };

  const unSug = (key: keyof Filled['suggested']) => setSug((s) => ({ ...s, [key]: false }));
  const clearMessages = () => {
    setError('');
    setSaved('');
  };

  const fillForMe = () => {
    const result = smartFill(quick, { today, people: helpers, keyResults: krOptions });
    if (!result) {
      setError('Describe the task first, or pick a starter.');
      return;
    }
    setTitle(result.title);
    setDesc(result.desc);
    setStatus(result.status);
    setDate(result.date);
    setPriority(result.priority);
    setHelperId(result.helperId);
    setKrId(result.krId);
    setSug(result.suggested);
    setFilled(Object.values(result.suggested).filter(Boolean).length);
    clearMessages();
  };

  const writeForMe = () => {
    const text = writeDescription({ quick, title, status, date, helperName, kr: krOptions.find((k) => k.id === krId) });
    if (!text) {
      setError('Add a title or describe the task first, then I can write the description.');
      return;
    }
    setDesc(text);
    setSug((s) => ({ ...s, desc: true }));
    clearMessages();
  };

  const pickTemplate = (tpl: Template) => {
    setTitle(tpl.title);
    setDesc(tpl.desc);
    setPriority(tpl.priority);
    setHelperId(helpers.some((h) => h.id === tpl.helperId) ? tpl.helperId : '');
    setKrId(keyResults.some((k) => k.id === tpl.krId) ? tpl.krId : '');
    setSug({});
    clearMessages();
  };

  const saveTemplate = () => {
    const name = tplName.trim() || title.trim();
    if (!name) {
      setError('Give the template a name, or add a title first.');
      return;
    }
    const tpl: Template = { id: `t${Date.now()}`, label: name, title, desc, priority, helperId, krId };
    const next = [tpl, ...templates.filter((t) => t.label !== name)];
    setTemplates(next);
    saveTemplates(me, next);
    setNaming(false);
    setTplName('');
    setError('');
    setSaved(`Template “${name}” saved. You’ll find it under My templates at the top of this form.`);
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Pending[] = [];
    for (const file of Array.from(files)) {
      const problem = uploadProblem(file);
      if (problem) setError(problem);
      else next.push({ kind: 'file', file });
    }
    if (next.length) setPending((list) => [...list, ...next]);
  };
  const addLink = () => {
    const url = linkDraft.trim();
    if (!url) return;
    setPending((list) => [...list, { kind: 'link', url }]);
    setLinkDraft('');
  };

  const validate = (): string | null => {
    const name = title.trim();
    if (!name) return 'Add a title so it’s easy to find later.';
    if (name.length > MAX_TITLE) return `Keep the title under ${MAX_TITLE} characters. Put the rest in the description.`;
    if (!status) return 'Choose a status: To do, In progress or Done.';
    if (done && !editing) {
      if (!date) return 'Add the date it was finished.';
      if (date > today) return 'A completion date can’t be in the future.';
      if (date < earliestDone) return 'Pick a completion date in the past year.';
    }
    const periodProblem = outsideGoalPeriod(kr, done ? (editing ? today : date) : date || null);
    if (periodProblem) return `${periodProblem} Pick another day, or link a different key result.`;
    if (linkDraft.trim()) return 'Add the link you typed (press Add), or clear it.';
    return null;
  };

  const save = async () => {
    if (busy) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      setSaved('');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (task) {
        const patch: TaskPatch = {};
        if (title.trim() !== task.title) patch.title = title.trim();
        if (desc !== (task.description || '')) patch.description = desc.trim();
        if (!done && date !== initial.date) patch.dueDate = date || null;
        if (priority !== initial.priority) patch.priority = toServerPriority(priority);
        if (task.assigneeId === me && helperId !== initial.helperId) patch.supporterId = helperId || null;
        const krChanged = krId !== initial.krId;
        // Unlink first, so a new due day is checked against the key result it will belong to.
        if (krChanged && initial.krId) await linkKeyResult(task.id, null);
        if (Object.keys(patch).length) await updateTask(task.id, patch);
        if (krChanged && krId) await linkKeyResult(task.id, krId);
        if (status !== initial.status) {
          if (done) await submitTask(task.id);
          else await setTaskStatus(task.id, status === 'progress' ? 'IN_PROGRESS' : 'CREATED');
        }
        await refreshTasks();
        toast(done && status !== initial.status ? `Submitted. ${cap(reviewer)} has been asked to verify it. It’s locked until then.` : 'Changes saved.');
        onClose();
        return;
      }

      if (!org) throw new Error('No organisation');
      const created = await createTask({
        organizationId: org.id,
        assigneeId: owner,
        title: title.trim(),
        description: desc,
        dueDay: done ? null : date || null,
        keyResultId: krId || null,
        priority: toServerPriority(priority),
        supporterId: helperId || null,
        completedOn: done ? date : null,
        inProgress: status === 'progress',
      });
      const failed = await attachAll(created.id, done ? pending : []);
      // You verify the work of the people you look after, so work you log for them is verified straight away.
      let verifyFailed = false;
      if (other && done) {
        try {
          await verifyTask(created.id, '');
        } catch {
          verifyFailed = true;
        }
      }
      await refreshTasks();
      let message: string;
      if (other && done) {
        message = verifyFailed
          ? `Logged for ${other.name}, but it didn’t verify. Verify it from the task.`
          : `Logged for ${otherFirst} and verified, because you logged it yourself. They’ve been notified.`;
      } else if (other) message = `Task assigned to ${other.name}. They’ve been notified.`;
      else if (done) message = `“${title.trim()}” logged and sent to ${reviewer} for verification.`;
      else if (krId && role !== 'admin') message = `Task created. ${cap(reviewer)} was alerted because it’s linked to an OKR.`;
      else message = `Task created. It’s in your tracker under ${status === 'todo' ? 'To Do' : 'In Progress'}.`;
      if (failed.length) message += ` ${failed.join(', ')} didn't attach: add it from the task.`;
      if (createMore) {
        setQuick('');
        setTitle('');
        setDesc('');
        setPending([]);
        setSug({});
        setFilled(0);
        setSaved(`Saved: ${message} Status, date, assignee, key result and supporter are kept for the next one.`);
        firstRef.current?.focus();
      } else {
        toast(message);
        onClose();
      }
    } catch (err) {
      setError(errorText(err, editing ? "Your changes didn't save. Try again." : "The task didn't save. Try again."));
    } finally {
      setBusy(false);
    }
  };

  let statusHint: string;
  if (!status) statusHint = 'Pick one. Forgot to log something? Choose Done and set the date it was finished.';
  else if (other && status === 'todo') statusHint = `${otherFirst} sees it in their To Do list and starts it when ready.`;
  else if (other && status === 'progress') statusHint = `${otherFirst} sees it under In Progress. Only they can change its status.`;
  else if (other) statusHint = `Logged as finished. Because you verify ${otherFirst}’s work, it’s verified straight away.`;
  else if (status === 'todo') statusHint = 'Planned work. Start it from your tracker when you begin.';
  else if (status === 'progress') statusHint = 'Already under way. Submit it for review when it’s finished.';
  else statusHint = editing ? `Marked as finished. It goes straight to ${reviewer} to verify.` : `Logged as finished. It goes straight to ${reviewer} to verify.`;

  let krHint: string;
  if (!goalsLoaded) krHint = '';
  else if (!keyResults.length) krHint = other ? `${otherFirst} has no OKRs yet. Set one from their page.` : 'You have no OKRs yet. Your team lead sets them.';
  else if (kr && other) krHint = `Once verified, it moves “${kr.goal}” for ${otherFirst}.`;
  else if (kr && role === 'admin') krHint = `Once verified, it moves “${kr.goal}”.`;
  else if (kr) krHint = `${cap(reviewer)} is alerted automatically because this task is linked to an OKR. Once verified, it moves “${kr.goal}”.`;
  else krHint = 'Not linked to an OKR, so nobody is alerted. It still shows in the tracker.';
  const doneNote = other
    ? `Logged as done${date ? ` on ${dateLabel(date)}` : ''} for ${otherFirst}. You verify their work, so it’s verified straight away and they’re notified.`
    : `Logged as done${date ? ` on ${dateLabel(date)}` : ''}. It goes straight to ${reviewer} for verification${date && date < today ? ' and is marked as logged after the fact' : ''}. Evidence helps it get verified faster.`;
  let ownerHint: string;
  if (other) ownerHint = `${otherFirst} is notified and sees it in their tracker.`;
  else if (!editing && role !== 'member') ownerHint = `Your own task. ${cap(myVerifier)} verifies it.`;
  else ownerHint = 'Team members create tasks for themselves. Your team lead can also assign tasks to you.';
  let submitLabel: string;
  if (editing) submitLabel = 'Save changes';
  else if (other) submitLabel = done ? 'Log & verify' : 'Assign task';
  else submitLabel = done ? 'Log & send for verification' : 'Create Task';

  return (
    <div className="sa-modal" onKeyDown={onKeyDown} onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${ids}-h`} className="sa-dialog">
        <header className="sa-dialog-head">
          <div>
            <h2 id={`${ids}-h`}>{editing ? 'Edit Task' : other ? 'Assign a Task' : 'Create New Task'}</h2>
            <p>Capture what the task is, when, who's involved and which OKR it moves.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="sa-stamp">TASK ENTRY</span>
            <button type="button" className="sa-x" aria-label="Close" onClick={requestClose}>×</button>
          </div>
        </header>

        <div className="sa-dialog-body">
          {saved && <div className="sa-note is-ok" role="status">{saved}</div>}

          {!editing && (
            <section className="sa-fsec is-soft">
              <p className="sa-eyebrow">SMART ASSISTANT</p>
              {templates.length > 0 && (
                <div className="sa-chip-row" style={{ marginBottom: 8 }}>
                  <span className="sa-chip-label is-strong">My templates:</span>
                  {templates.map((tpl) => (
                    <button key={tpl.id} type="button" className="sa-chip is-mine" onClick={() => pickTemplate(tpl)}>{tpl.label}</button>
                  ))}
                  <span className="sa-hint">Fills the form straight away. Set the status and date yourself.</span>
                </div>
              )}
              <div className="sa-chip-row">
                <span className="sa-chip-label">Starters:</span>
                {STARTERS.map((s) => (
                  <button key={s.label} type="button" className="sa-chip" style={{ minHeight: 36, padding: '0 14px' }} onClick={() => { setQuick(s.text); setError(''); }}>{s.label}</button>
                ))}
              </div>
              <p className="sa-hint" style={{ marginTop: 6 }}>Starters put a sentence in the box below for you to complete. Save any task as your own template from the bottom of this form.</p>
              <label htmlFor={`${ids}-q`} className="sa-label" style={{ margin: '12px 0 6px' }}>Tell us about the task in your own words</label>
              <textarea
                id={`${ids}-q`} ref={(el) => { firstRef.current = el; }} rows={2} className="sa-input sa-textarea" style={{ fontSize: 15 }}
                value={quick} maxLength={2000} onChange={(e) => { setQuick(e.target.value); setError(''); }}
                placeholder={other ? 'e.g. Send the onboarding pack to Kora Foods by next week. Urgent.' : 'e.g. Met Kora Foods yesterday with Ifeoma to agree their go-live date. They picked 15 January.'}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
                <button type="button" className="sa-btn is-dark is-sm" style={{ minHeight: 44 }} onClick={fillForMe}>
                  <span style={{ color: 'var(--stamp)', display: 'flex' }}><Sparkle /></span>Fill in the form for me
                </button>
                <span className="sa-hint">{filled ? `Filled ${filled} fields. Check the ones marked SUGGESTED before saving.` : 'Picks up the title, description, dates, people, priority and the OKR it moves.'}</span>
              </div>
            </section>
          )}

          <section className="sa-fsec">
            <p className="sa-eyebrow">TASK BRIEF</p>
            <label htmlFor={`${ids}-t`} className="sa-flabel">Title *<Sug on={sug.title} /></label>
            <input
              id={`${ids}-t`} ref={(el) => { if (editing) firstRef.current = el; }} className="sa-input" style={{ fontSize: 15, fontWeight: 500 }}
              value={title} maxLength={MAX_TITLE + 50} placeholder="What is the task?" autoComplete="off"
              onChange={(e) => { setTitle(e.target.value); unSug('title'); setError(''); }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, margin: '14px 0 6px', flexWrap: 'wrap' }}>
              <label htmlFor={`${ids}-d`} className="sa-flabel" style={{ margin: 0 }}>Description<Sug on={sug.desc} /></label>
              <button type="button" className="sa-chip is-strong" onClick={writeForMe} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: 'var(--accent)', display: 'flex' }}><Sparkle size={13} /></span>Write it for me
              </button>
            </div>
            <textarea
              id={`${ids}-d`} rows={4} className="sa-input sa-textarea" value={desc} maxLength={5000}
              placeholder="What is it, why does it matter, and what does done look like?"
              onChange={(e) => { setDesc(e.target.value); unSug('desc'); }}
            />
            <p className="sa-hint" style={{ marginTop: 6 }}>{other ? `Write it so ${otherFirst} knows exactly what done looks like.` : 'A clear description helps whoever verifies the task do it without asking you questions.'}</p>
          </section>

          <section className="sa-fsec">
            <p className="sa-eyebrow">STATUS &amp; TIMELINE</p>
            <div className="sa-flabel" id={`${ids}-st`} style={{ marginBottom: 8 }}>Status *<Sug on={sug.status} /></div>
            <div role="radiogroup" aria-labelledby={`${ids}-st`} className="sa-chip-row">
              {([['todo', 'To do'], ['progress', 'In progress'], ['done', 'Done']] as const).map(([value, label]) => (
                <button
                  key={value} type="button" role="radio" aria-checked={status === value} className="sa-status"
                  onClick={() => { setStatus(value); unSug('status'); setError(''); if (value === 'done' && !editing && (!date || date > today)) setDate(today); }}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="sa-hint" style={{ marginTop: 8 }}>{statusHint}</p>
            <div className="sa-fields">
              {!(done && editing) && (
                <div>
                  <label htmlFor={`${ids}-dt`} className="sa-flabel">{done ? 'Date completed *' : 'Due date'}<Sug on={sug.date} /></label>
                  <input
                    id={`${ids}-dt`} type="date" className="sa-input" style={{ fontSize: 15, fontWeight: 500 }} value={date}
                    max={done ? today : undefined} min={done ? earliestDone : undefined}
                    onChange={(e) => { setDate(e.target.value); unSug('date'); setError(''); }}
                  />
                </div>
              )}
              <div style={{ flexBasis: 160 }}>
                <label htmlFor={`${ids}-p`} className="sa-flabel">Priority<Sug on={sug.priority} /></label>
                <select id={`${ids}-p`} className="sa-select" style={{ width: '100%', fontSize: 15 }} value={priority} onChange={(e) => { setPriority(e.target.value as Priority); unSug('priority'); }}>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>
          </section>

          <div className="sa-fsec-row">
            <section className="sa-fsec">
              <p className="sa-eyebrow">OWNERSHIP</p>
              {!editing && (mine.length > 0 || (other && !pickable)) ? (
                <>
                  <label htmlFor={`${ids}-o`} className="sa-flabel">Primary assignee *</label>
                  <select
                    id={`${ids}-o`} className="sa-select" style={{ width: '100%', fontSize: 15 }} value={ownerPick}
                    onChange={(e) => {
                      const next = e.target.value;
                      setOwnerPick(next);
                      setKrId('');
                      if (helperId === next) setHelperId('');
                      clearMessages();
                    }}
                  >
                    <option value="">Me ({user?.name || user?.email || ''})</option>
                    {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    {other && !pickable && <option value={other.id}>{other.name}</option>}
                  </select>
                </>
              ) : (
                <>
                  <p className="sa-label">Primary assignee *</p>
                  <div className="sa-fixed">{task && task.assigneeId !== me ? (task.assignee?.name || task.assignee?.email || 'A teammate') : `Me (${user?.name || user?.email || ''})`}</div>
                </>
              )}
              <p className="sa-hint" style={{ marginTop: 6 }}>{ownerHint}</p>
              <label htmlFor={`${ids}-h2`} className="sa-flabel" style={{ margin: '12px 0 6px' }}>Supported by (optional)<Sug on={sug.helper} /></label>
              <select
                id={`${ids}-h2`} className="sa-select" style={{ width: '100%', fontSize: 15 }} value={helperId}
                disabled={Boolean(task && task.assigneeId !== me)} onChange={(e) => { setHelperId(e.target.value); unSug('helper'); }}
              >
                <option value="">No one</option>
                {helpers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                {helperId && !helpers.some((h) => h.id === helperId) && (
                  <option value={helperId}>{task?.supporter?.name || task?.supporter?.email || 'Current supporter'}</option>
                )}
              </select>
              <p className="sa-hint" style={{ marginTop: 6 }}>{helperName ? `${helperName.split(' ')[0]} is notified and can comment on this task.` : 'Supporters are notified and can comment, but only the owner can change the status.'}</p>
            </section>
            <section className="sa-fsec">
              <p className="sa-eyebrow">OKR CONTRIBUTION</p>
              <div className="sa-flabel" id={`${ids}-kr`}>Key result it moves<Sug on={sug.kr} /></div>
              {!goalsLoaded ? (
                <p className="sa-hint" role="status">{other ? 'Loading their OKRs…' : 'Loading your OKRs…'}</p>
              ) : (
                <div role="radiogroup" aria-labelledby={`${ids}-kr`}>
                  {keyResults.map((k) => (
                    <button key={k.id} type="button" role="radio" aria-checked={krId === k.id} className="sa-kr-opt" onClick={() => { setKrId(k.id); unSug('kr'); setError(''); }}>
                      <span>{k.title}</span><span className="sa-hint">{k.goal}</span>
                    </button>
                  ))}
                  {missingKr && (
                    <button type="button" role="radio" aria-checked={krId === missingKr.id} className="sa-kr-opt" onClick={() => setKrId(missingKr.id)}>
                      <span>{missingKr.title}</span><span className="sa-hint">{missingKr.okr?.title || 'Closed OKR'}</span>
                    </button>
                  )}
                  <button type="button" role="radio" aria-checked={krId === ''} className="sa-kr-opt" onClick={() => { setKrId(''); unSug('kr'); setError(''); }}>
                    <span>General</span><span className="sa-hint">Not attached to any OKR</span>
                  </button>
                </div>
              )}
              {krHint && <p className="sa-hint" style={{ marginTop: 2 }}>{krHint}</p>}
            </section>
          </div>

          {done && (
            <section className="sa-fsec is-done">
              <p>{editing ? `Submitted today. It goes straight to ${reviewer} for verification. Add evidence from the task page.` : doneNote}</p>
              {!editing && (
                <button type="button" className="sa-btn is-sm" style={{ minHeight: 44, borderColor: 'var(--amber-ink)', color: 'var(--amber-ink)' }} aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
                  + Attach evidence ({pending.length})
                </button>
              )}
              {!editing && adding && (
                <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input id={`${ids}-file`} type="file" multiple accept={UPLOAD_ACCEPT} className="visually-hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
                  <label htmlFor={`${ids}-file`} className="sa-btn is-sm" style={{ alignSelf: 'flex-start' }}>Upload a file</label>
                  <p className="sa-hint">PDF, Word, text or image, up to 5 MB.</p>
                  <div className="sa-inline">
                    <label htmlFor={`${ids}-link`} className="visually-hidden">Add a link</label>
                    <input
                      id={`${ids}-link`} className="sa-input" type="url" inputMode="url" placeholder="Or paste a link (https://…)" value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }}
                    />
                    <button type="button" className="sa-btn is-sm" onClick={addLink}>Add</button>
                  </div>
                </div>
              )}
              {!editing && pending.length > 0 && (
                <ul className="sa-queue">
                  {pending.map((item, index) => (
                    <li key={index}>
                      <span>{item.kind === 'file' ? item.file.name : item.url}</span>
                      <button type="button" className="sa-link" onClick={() => setPending((list) => list.filter((_, i) => i !== index))}>
                        Remove<span className="visually-hidden"> {item.kind === 'file' ? item.file.name : item.url}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {!editing && (
            <section className="sa-fsec is-dashed">
              {naming ? (
                <>
                  <label htmlFor={`${ids}-tn`} className="sa-label">Template name</label>
                  <div className="sa-chip-row">
                    <input id={`${ids}-tn`} type="text" className="sa-input" style={{ flex: '1 1 240px', minHeight: 42, borderColor: 'var(--field)' }} value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="e.g. Weekly client check-in" />
                    <button type="button" className="sa-btn is-dark is-sm" style={{ minHeight: 42 }} onClick={saveTemplate}>Save template</button>
                    <button type="button" className="sa-btn is-sm" style={{ minHeight: 42 }} onClick={() => { setNaming(false); setTplName(''); }}>Cancel</button>
                  </div>
                  <p className="sa-hint" style={{ marginTop: 6 }}>Only you can see your templates. Saving a template doesn't create a task.</p>
                </>
              ) : (
                <div className="sa-chip-row" style={{ gap: 12 }}>
                  <button type="button" className="sa-btn is-outline is-sm" onClick={() => { setNaming(true); setTplName(title); setError(''); }}>Save as template</button>
                  <span className="sa-hint" style={{ flex: '1 1 300px' }}>Reuse this task's title, description, priority, supporter and key result next time. Status and dates aren't saved.</span>
                </div>
              )}
            </section>
          )}

          {error && <p role="alert" className="sa-form-error">{error}</p>}
        </div>

        <footer className="sa-dialog-foot">
          {!editing && (
            <label className="sa-more-check">
              <input type="checkbox" checked={createMore} onChange={(e) => setCreateMore(e.target.checked)} />
              <span><strong>CREATE MORE</strong><span className="sa-hint" style={{ display: 'block' }}>Keeps the form open after saving. Status, date, assignee, key result and supporter carry over so the next one is quicker.</span></span>
            </label>
          )}
          <div className="sa-dialog-foot-actions">
            <button type="button" className="sa-btn" onClick={requestClose}>Cancel</button>
            <button type="button" className="sa-btn is-accent" onClick={save} disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/** Attaches queued evidence to a new task; returns the names that didn't make it. */
async function attachAll(taskId: string, items: Pending[]): Promise<string[]> {
  const failed: string[] = [];
  for (const item of items) {
    try {
      if (item.kind === 'file') await uploadEvidence(taskId, item.file);
      else await addEvidenceLink(taskId, item.url);
    } catch {
      failed.push(item.kind === 'file' ? `“${item.file.name}”` : 'A link');
    }
  }
  return failed;
}
