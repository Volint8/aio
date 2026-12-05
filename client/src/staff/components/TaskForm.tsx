import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { CloseIcon } from '../icons';
import { firstNameOf } from '../format';
import { dueDayOf, type ServerTask } from '../taskModel';
import {
  addEvidenceLink, createTask, errorText, linkKeyResult, updateTask, uploadEvidence, type TaskPatch,
} from '../taskApi';
import { outsideGoalPeriod, useMyGoals } from '../useMyGoals';
import { helpersFor, teamLeadsOf, uploadProblem, UPLOAD_ACCEPT } from '../taskDetailModel';
import { addDays, dayLabel, mondayOf } from '../week';
import { trapFocus } from '../dialog';

type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
const PRIORITIES: Array<{ value: Priority; label: string }> = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Med' },
  { value: 'HIGH', label: 'High' },
];
const SHOWN_GOALS = 3;
const MAX_TITLE = 200;

type Props = {
  /** Editing an existing task, or adding a new one. */
  task?: ServerTask | null;
  onClose: () => void;
  onSaved: (task: { id: string }) => void;
};

type Pending = { kind: 'file'; file: File } | { kind: 'link'; url: string };

/**
 * New task and Edit task. A sheet over the task list on phones, a dialog on wider screens.
 * "I've already done this" logs finished work on the day it was done and sends it straight for review.
 */
export default function TaskForm({ task, onClose, onSaved }: Props) {
  const editing = Boolean(task);
  const { user } = useAuth();
  const { org, today, refreshTasks, toast } = useStaff();
  const me = user?.id || '';
  const ids = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const { keyResults, loaded: goalsLoaded } = useMyGoals(org?.id, me, today);

  const initialKr = task?.krImpacts?.find((i) => i.okrKeyResult)?.okrKeyResult?.id || '';
  const initial = useMemo(() => ({
    title: task?.title || '',
    notes: task?.description || '',
    due: task ? dueDayOf(task) || '' : '',
    priority: ((task?.priority || 'MEDIUM').toUpperCase() as Priority),
    keyResultId: initialKr,
    helperId: task?.supporterId || '',
  }), [task, initialKr]);

  const [title, setTitle] = useState(initial.title);
  const [notes, setNotes] = useState(initial.notes);
  const [due, setDue] = useState(initial.due);
  const [priority, setPriority] = useState<Priority>(initial.priority);
  const [keyResultId, setKeyResultId] = useState(initial.keyResultId);
  const [helperId, setHelperId] = useState(initial.helperId);
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [doneOn, setDoneOn] = useState(today);
  const [showAllGoals, setShowAllGoals] = useState(false);
  const [moreOpen, setMoreOpen] = useState(Boolean(task?.description || task?.supporterId));
  const [pending, setPending] = useState<Pending[]>([]);
  const [linkDraft, setLinkDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [titleError, setTitleError] = useState('');

  const helpers = helpersFor(org, me);
  const leads = teamLeadsOf(org, me);
  const leadText = leads.length === 1 ? `Your team lead, ${firstNameOf(leads[0].name)},` : 'Your team lead';
  const isAssignee = !task || task.assigneeId === me;
  const earliestDone = addDays(today, -365);

  // Show the chosen goal even if it is not among the first few.
  const chosenIndex = keyResults.findIndex((kr) => kr.id === keyResultId);
  const goalsExpanded = showAllGoals || chosenIndex >= SHOWN_GOALS || keyResults.length === 0;
  const visibleGoals = goalsExpanded ? keyResults : keyResults.slice(0, SHOWN_GOALS);
  // A goal linked before but no longer open to this person: keep it listed so editing doesn't drop it silently.
  const missingKr = initialKr && goalsLoaded && !keyResults.some((kr) => kr.id === initialKr)
    ? task?.krImpacts?.find((i) => i.okrKeyResult?.id === initialKr)?.okrKeyResult
    : null;

  const dirty = title !== initial.title || notes !== initial.notes || due !== initial.due || priority !== initial.priority
    || keyResultId !== initial.keyResultId || helperId !== initial.helperId || alreadyDone || pending.length > 0;

  useEffect(() => {
    titleRef.current?.focus();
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

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Pending[] = [];
    for (const file of Array.from(files)) {
      const problem = uploadProblem(file);
      if (problem) {
        setError(problem);
        continue;
      }
      next.push({ kind: 'file', file });
    }
    if (next.length) setPending((list) => [...list, ...next]);
  };

  const addLinkDraft = () => {
    const url = linkDraft.trim();
    if (!url) return;
    setPending((list) => [...list, { kind: 'link', url }]);
    setLinkDraft('');
  };

  const keyResult = keyResults.find((kr) => kr.id === keyResultId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    const name = title.trim();
    if (!name) {
      setTitleError('Say what needs doing.');
      titleRef.current?.focus();
      return;
    }
    if (name.length > MAX_TITLE) {
      setTitleError(`Keep it under ${MAX_TITLE} characters. Put the rest in Notes.`);
      titleRef.current?.focus();
      return;
    }
    setTitleError('');
    if (alreadyDone && (!doneOn || doneOn > today || doneOn < earliestDone)) {
      setError('Pick the day you did it: today or a day in the past year.');
      return;
    }
    const periodProblem = outsideGoalPeriod(keyResult, alreadyDone ? doneOn : due || null);
    if (periodProblem) {
      setError(`${periodProblem} Pick another day, or link a different goal.`);
      return;
    }
    if (linkDraft.trim()) {
      setError('Add the link you typed (press Add), or clear it.');
      return;
    }

    setBusy(true);
    try {
      if (!task) {
        if (!org) throw new Error('No organisation');
        const created = await createTask({
          organizationId: org.id,
          assigneeId: me,
          title: name,
          description: notes,
          dueDay: alreadyDone ? null : due || null,
          keyResultId: keyResultId || null,
          priority,
          supporterId: helperId || null,
          completedOn: alreadyDone ? doneOn : null,
        });
        const failed = await attachAll(created.id, pending);
        await refreshTasks();
        toast(
          failed.length
            ? `Task added, but ${failed.join(', ')} didn't attach. Add it from the task.`
            : alreadyDone ? 'Logged and sent for review.' : 'Task added.',
        );
        onSaved(created);
        return;
      }

      const patch: TaskPatch = {};
      if (name !== task.title) patch.title = name;
      if (notes !== (task.description || '')) patch.description = notes.trim();
      if (due !== initial.due) patch.dueDate = due || null;
      if (priority !== initial.priority) patch.priority = priority;
      if (isAssignee && helperId !== initial.helperId) patch.supporterId = helperId || null;
      const krChanged = keyResultId !== initial.keyResultId;
      // Unlink first, so a new due day is checked against the goal it will belong to.
      if (krChanged && initial.keyResultId) await linkKeyResult(task.id, null);
      if (Object.keys(patch).length) await updateTask(task.id, patch);
      if (krChanged && keyResultId) await linkKeyResult(task.id, keyResultId);
      await refreshTasks();
      toast('Changes saved.');
      onSaved(task);
    } catch (err) {
      setError(errorText(err, editing ? "Your changes didn't save. Try again." : "The task didn't save. Try again."));
      setBusy(false);
    }
  };

  const nextMonday = addDays(mondayOf(today), 7);
  const dueChips = [
    { day: today, label: 'Today' },
    { day: addDays(today, 1), label: 'Tomorrow' },
    { day: nextMonday, label: 'Next Mon' },
  ].filter((chip, index, list) => list.findIndex((c) => c.day === chip.day) === index);

  return (
    <div className="sa-modal is-form" onKeyDown={onKeyDown}>
      <div className="sa-modal-backdrop" aria-hidden onClick={requestClose} />
      <div ref={dialogRef} className="sa-sheet" role="dialog" aria-modal="true" aria-labelledby={`${ids}-heading`}>
        <div className="sa-sheet-grab" aria-hidden />
        <header className="sa-sheet-head">
          <button type="button" className="sa-linkbtn sa-sheet-cancel" onClick={requestClose}>Cancel</button>
          <h1 id={`${ids}-heading`}>{editing ? 'Edit task' : 'New task'}</h1>
          <button type="button" className="sa-iconbtn sa-sheet-close" aria-label="Close" onClick={requestClose}><CloseIcon /></button>
        </header>

        <form id={`${ids}-form`} className="sa-sheet-body" onSubmit={submit} noValidate>
          <div className="sa-form-cols">
            <div className="sa-form-col">
              <div>
                <label htmlFor={`${ids}-title`} className="sa-label">What needs doing?</label>
                <input
                  id={`${ids}-title`} ref={titleRef} className="sa-input" value={title} maxLength={MAX_TITLE + 50}
                  onChange={(e) => { setTitle(e.target.value); if (titleError) setTitleError(''); }}
                  aria-invalid={Boolean(titleError)} aria-describedby={titleError ? `${ids}-title-error` : undefined}
                  placeholder="e.g. Call Kora Foods about their go-live date" autoComplete="off" enterKeyHint="done"
                />
                {titleError && <p id={`${ids}-title-error`} className="sa-form-error">{titleError}</p>}
              </div>

              <fieldset className="sa-fieldset">
                <legend className="sa-label">Which goal does it move?</legend>
                <p className="sa-help">Linked tasks count towards your goals and your review.</p>
                {!goalsLoaded ? (
                  <p className="sa-help" role="status">Loading your goals…</p>
                ) : keyResults.length === 0 && !missingKr ? (
                  <p className="sa-empty-line">You have no open goals to link yet. Your team lead sets them up.</p>
                ) : (
                  <div className="sa-choices">
                    {visibleGoals.map((kr) => (
                      <label key={kr.id} className="sa-choice">
                        <input type="radio" name={`${ids}-kr`} value={kr.id} checked={keyResultId === kr.id} onChange={() => setKeyResultId(kr.id)} />
                        <span><span className="sa-choice-title">{kr.title}</span><span className="sa-choice-sub">{kr.goal}</span></span>
                      </label>
                    ))}
                    {missingKr && (
                      <label className="sa-choice">
                        <input type="radio" name={`${ids}-kr`} value={missingKr.id} checked={keyResultId === missingKr.id} onChange={() => setKeyResultId(missingKr.id)} />
                        <span><span className="sa-choice-title">{missingKr.title}</span><span className="sa-choice-sub">{missingKr.okr?.title || 'Closed goal'}</span></span>
                      </label>
                    )}
                    {goalsExpanded ? (
                      <label className="sa-choice is-plain">
                        <input type="radio" name={`${ids}-kr`} value="" checked={keyResultId === ''} onChange={() => setKeyResultId('')} />
                        <span className="sa-choice-title">Keep it unlinked</span>
                      </label>
                    ) : (
                      <button type="button" className="sa-linkbtn sa-choice-more" onClick={() => setShowAllGoals(true)}>
                        {keyResults.length > SHOWN_GOALS ? 'Show all goals · or keep it unlinked' : 'Keep it unlinked'}
                      </button>
                    )}
                  </div>
                )}
              </fieldset>
            </div>

            <div className="sa-form-col">
              {!editing && (
                <label className="sa-switch">
                  <input type="checkbox" checked={alreadyDone} onChange={(e) => setAlreadyDone(e.target.checked)} />
                  <span className="sa-switch-track" aria-hidden />
                  <span>
                    <span className="sa-switch-label">I've already done this</span>
                    <span className="sa-switch-sub">Log work you finished, on the day you did it.</span>
                  </span>
                </label>
              )}

              <div className="sa-form-row">
                {alreadyDone ? (
                  <div className="sa-form-field">
                    <label htmlFor={`${ids}-done`} className="sa-label">Done on</label>
                    <input id={`${ids}-done`} type="date" className="sa-input" value={doneOn} min={earliestDone} max={today} onChange={(e) => setDoneOn(e.target.value)} />
                  </div>
                ) : (
                  <div className="sa-form-field">
                    <label htmlFor={`${ids}-due`} className="sa-label">Due <span className="sa-optional">(optional)</span></label>
                    <input id={`${ids}-due`} type="date" className="sa-input" value={due} onChange={(e) => setDue(e.target.value)} />
                    <div className="sa-chips" role="group" aria-label="Quick due days">
                      {dueChips.map((chip) => (
                        <button key={chip.label} type="button" className="sa-chip" aria-pressed={due === chip.day} onClick={() => setDue(chip.day)}>
                          {chip.label}
                        </button>
                      ))}
                      {due && <button type="button" className="sa-chip" onClick={() => setDue('')}>No date</button>}
                    </div>
                    {due && <p className="sa-help sa-due-echo">{dayLabel(due)}</p>}
                  </div>
                )}
                <fieldset className="sa-fieldset sa-form-field">
                  <legend className="sa-label">Priority</legend>
                  <div className="sa-segmented">
                    {PRIORITIES.map((p) => (
                      <label key={p.value}>
                        <input type="radio" name={`${ids}-priority`} value={p.value} checked={priority === p.value} onChange={() => setPriority(p.value)} />
                        <span>{p.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>

              <details className="sa-more" open={moreOpen} onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}>
                <summary>More details&nbsp;<span className="sa-optional">· notes, helpers{editing ? '' : ', files'}</span></summary>
                <div className="sa-more-body">
                  <div>
                    <label htmlFor={`${ids}-notes`} className="sa-label">Notes <span className="sa-optional">(optional)</span></label>
                    <textarea id={`${ids}-notes`} className="sa-input sa-textarea" rows={3} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                  {isAssignee && (
                    <div>
                      <label htmlFor={`${ids}-help`} className="sa-label">Who's helping? <span className="sa-optional">(optional)</span></label>
                      <select id={`${ids}-help`} className="sa-input" value={helperId} onChange={(e) => setHelperId(e.target.value)}>
                        <option value="">No one</option>
                        {helpers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                        {helperId && !helpers.some((h) => h.id === helperId) && (
                          <option value={helperId}>{task?.supporter?.name || task?.supporter?.email || 'Current helper'}</option>
                        )}
                      </select>
                    </div>
                  )}
                  {!editing && (
                    <div>
                      <p className="sa-label">Evidence <span className="sa-optional">(optional)</span></p>
                      {pending.length > 0 && (
                        <ul className="sa-pending">
                          {pending.map((item, index) => (
                            <li key={index}>
                              <span>{item.kind === 'file' ? item.file.name : item.url}</span>
                              <button type="button" className="sa-linkbtn" onClick={() => setPending((list) => list.filter((_, i) => i !== index))}>
                                Remove<span className="visually-hidden"> {item.kind === 'file' ? item.file.name : item.url}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <input id={`${ids}-file`} type="file" multiple accept={UPLOAD_ACCEPT} className="visually-hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
                      <label htmlFor={`${ids}-file`} className="sa-add-evidence">+ Attach a file</label>
                      <div className="sa-link-inline">
                        <label htmlFor={`${ids}-link`} className="visually-hidden">Add a link</label>
                        <input
                          id={`${ids}-link`} className="sa-input" type="url" inputMode="url" placeholder="Or paste a link" value={linkDraft}
                          onChange={(e) => setLinkDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLinkDraft(); } }}
                        />
                        <button type="button" className="sa-btn is-small" onClick={addLinkDraft}>Add</button>
                      </div>
                    </div>
                  )}
                </div>
              </details>
            </div>
          </div>
          {error && <p className="sa-form-error" role="alert">{error}</p>}
        </form>

        <footer className="sa-sheet-foot">
          <p className="sa-help">
            {editing
              ? 'Changes show in the task’s activity.'
              : alreadyDone
                ? `It goes straight to ${leads.length === 1 ? firstNameOf(leads[0].name) : 'your team lead'} for review.`
                : `New tasks start as To do. ${leadText} can see this task.`}
          </p>
          <div className="sa-sheet-actions">
            <button type="button" className="sa-btn sa-desktop-only" onClick={requestClose}>Cancel</button>
            <button type="submit" form={`${ids}-form`} className="sa-btn is-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : alreadyDone ? 'Log it as done' : 'Add task'}
            </button>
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
      failed.push(item.kind === 'file' ? `“${item.file.name}”` : 'a link');
    }
  }
  return failed;
}
