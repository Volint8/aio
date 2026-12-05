import { useId, useRef, useState, type FormEvent } from 'react';
import { createTask, errorText } from '../taskApi';
import { outsideGoalPeriod, type MyKeyResult } from '../useMyGoals';
import { addDays, dayLabel, dayName, dateLabel } from '../week';
import type { ServerTask } from '../taskModel';

type Common = {
  organizationId: string;
  userId: string;
  today: string;
  keyResults: MyKeyResult[];
  onCreated: (task: ServerTask) => void;
};

type Props =
  | (Common & { mode: 'plan'; days: string[]; defaultDay: string })
  | (Common & { mode: 'done' });

/**
 * A short form for adding work quickly. In "plan" mode it adds a task for a day this week;
 * in "done" mode it logs work that is already finished, on the day it was done, and sends it for review.
 */
export default function QuickAdd(props: Props) {
  const { organizationId, userId, today, keyResults, onCreated, mode } = props;
  const ids = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(mode === 'plan' ? props.defaultDay : today);
  const [keyResultId, setKeyResultId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');

  const keyResult = keyResults.find((kr) => kr.id === keyResultId);
  const earliest = addDays(today, -365);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const name = title.trim();
    if (!name) {
      setError(mode === 'plan' ? 'Write what you will work on.' : 'Write what you did.');
      titleRef.current?.focus();
      return;
    }
    if (mode === 'done' && (!day || day > today || day < earliest)) {
      setError(day > today ? "The day can't be in the future." : 'Choose a day in the last 12 months.');
      return;
    }
    const periodProblem = outsideGoalPeriod(keyResult, day);
    if (periodProblem) {
      setError(`${periodProblem} Pick another day or another goal.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const task = await createTask({
        organizationId,
        assigneeId: userId,
        title: name,
        keyResultId: keyResultId || null,
        ...(mode === 'plan' ? { dueDay: day } : { completedOn: day, dueDay: day }),
      });
      onCreated(task);
      setAdded(mode === 'plan' ? `Added “${name}” for ${dayName(day)}.` : `Logged “${name}” and sent it for review.`);
      setTitle('');
      titleRef.current?.focus();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sa-quickadd" onSubmit={submit} noValidate>
      <label className="sa-label" htmlFor={`${ids}-title`}>{mode === 'plan' ? 'What will you work on?' : 'What did you do?'}</label>
      <input
        id={`${ids}-title`}
        ref={titleRef}
        className="sa-input"
        type="text"
        value={title}
        maxLength={200}
        autoComplete="off"
        enterKeyHint={mode === 'plan' ? 'done' : 'send'}
        placeholder={mode === 'plan' ? 'e.g. Call Kora Foods about go-live' : 'e.g. Fixed the invoice template'}
        onChange={(e) => {
          setTitle(e.target.value);
          if (error) setError('');
        }}
      />

      {mode === 'plan' ? (
        <fieldset className="sa-fieldset">
          <legend className="sa-label">Day</legend>
          <div className="sa-daychips">
            {props.days.map((d) => (
              <button
                key={d}
                type="button"
                className="sa-daychip"
                aria-pressed={d === day}
                disabled={d < today}
                aria-label={dayLabel(d)}
                onClick={() => setDay(d)}
              >
                <span>{dayName(d)}</span>
                <span className="sa-mono">{dateLabel(d).split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <div>
          <label className="sa-label" htmlFor={`${ids}-day`}>Done on</label>
          <input
            id={`${ids}-day`}
            className="sa-input"
            type="date"
            value={day}
            min={earliest}
            max={today}
            onChange={(e) => setDay(e.target.value)}
          />
        </div>
      )}

      {keyResults.length > 0 && (
        <div>
          <label className="sa-label" htmlFor={`${ids}-goal`}>Which goal does it move? <span className="sa-optional">Optional</span></label>
          <select id={`${ids}-goal`} className="sa-input" value={keyResultId} onChange={(e) => setKeyResultId(e.target.value)}>
            <option value="">No goal</option>
            {keyResults.map((kr) => (
              <option key={kr.id} value={kr.id}>{kr.title} · {kr.goal}</option>
            ))}
          </select>
        </div>
      )}

      {error && <p className="sa-form-error" role="alert">{error}</p>}
      <div className="sa-quickadd-foot">
        <button type="submit" className={`sa-btn ${mode === 'plan' ? 'is-dark' : 'is-primary'}`} disabled={busy}>
          {busy ? 'Saving…' : mode === 'plan' ? 'Add to my week' : 'Log it as done'}
        </button>
        <p className="sa-added" role="status">{added}</p>
      </div>
    </form>
  );
}
