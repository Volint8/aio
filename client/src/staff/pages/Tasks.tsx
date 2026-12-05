import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { CloseIcon, PlusIcon, SearchIcon } from '../icons';
import { firstNameOf } from '../format';
import {
  countByStage, daysOverdue, dueText, GROUP_LABEL, goalOf, groupActive, STATE_LABEL, stageOf, stateOf, type ServerTask, type Stage,
} from '../taskModel';
import {
  FILTER_LABEL, FILTERS, groupVerified, inStage, isSupporting, matchesFilter, matchesSearch, parseFilter, parseStage,
  sortSubmitted, type TaskFilter,
} from '../taskActions';
import { shortDate } from '../taskDetailModel';
import { fetchTask } from '../taskApi';
import { PHONE_QUERY, SPLIT_QUERY, useMediaQuery } from '../useMediaQuery';
import { weekdayIndex } from '../week';
import TaskDetail from '../components/TaskDetail';
import TaskForm from '../components/TaskForm';

const STAGES: Array<{ stage: Stage; label: string }> = [
  { stage: 'active', label: 'Active' },
  { stage: 'submitted', label: 'Submitted' },
  { stage: 'verified', label: 'Verified' },
];

type Section = { key: string; label: string; attention?: boolean; tasks: ServerTask[] };

/** My tasks: Active, Submitted and Verified, with filters and search. On wide screens the chosen task sits beside the list. */
export default function Tasks({ mode }: { mode?: 'new' | 'edit' }) {
  const { taskId } = useParams();
  const { user } = useAuth();
  const { tasks, tasksLoaded, today } = useStaff();
  const me = user?.id || '';
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const split = useMediaQuery(SPLIT_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const listed = taskId ? tasks.find((t) => t.id === taskId) : undefined;
  const listedStage = listed ? stageOf(stateOf(listed)) : null;
  const stage: Stage = parseStage(params.get('stage')) ?? listedStage ?? 'active';
  const filter = parseFilter(params.get('show'));
  const search = params.toString() ? `?${params.toString()}` : '';
  const listPath = `/tasks${search}`;

  const counts = useMemo(() => countByStage(tasks), [tasks]);
  const inThisStage = useMemo(() => tasks.filter((t) => inStage(t, stage)), [tasks, stage]);
  const supportingCount = inThisStage.filter((t) => isSupporting(t, me)).length;
  const visible = useMemo(
    () => inThisStage.filter((t) => matchesFilter(t, filter, me) && matchesSearch(t, query)),
    [inThisStage, filter, me, query],
  );

  const sections: Section[] = useMemo(() => {
    if (stage === 'active') {
      return groupActive(visible, today).map(({ group, tasks: list }) => ({
        key: group, label: GROUP_LABEL[group], attention: group === 'attention', tasks: list,
      }));
    }
    if (stage === 'submitted') return visible.length ? [{ key: 'waiting', label: 'Waiting for review', tasks: sortSubmitted(visible) }] : [];
    return groupVerified(visible).map((g) => ({ key: g.key, label: g.label, tasks: g.tasks }));
  }, [stage, visible, today]);

  const ordered = sections.flatMap((s) => s.tasks);
  const selectedId = taskId ?? (split && mode !== 'new' ? ordered[0]?.id : undefined);

  // The search box opens on phones when someone has typed a search already.
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const setStage = (next: Stage) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('stage', next);
    if (taskId) navigate({ pathname: '/tasks', search: `?${nextParams}` }, { replace: true });
    else setParams(nextParams, { replace: true });
  };
  const setFilter = (next: TaskFilter) => {
    const nextParams = new URLSearchParams(params);
    if (next === 'all') nextParams.delete('show');
    else nextParams.set('show', next);
    if (!nextParams.get('stage')) nextParams.set('stage', stage);
    setParams(nextParams, { replace: true });
  };

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = STAGES.findIndex((s) => s.stage === stage);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % STAGES.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + STAGES.length) % STAGES.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = STAGES.length - 1;
    if (next < 0) return;
    event.preventDefault();
    setStage(STAGES[next].stage);
    tabRefs.current[next]?.focus();
  };

  const closeForm = () => {
    if (mode === 'edit' && taskId) navigate({ pathname: `/tasks/${taskId}`, search }, { replace: true });
    else navigate((location.state as { from?: string } | null)?.from || listPath, { replace: true });
  };
  const formSaved = (saved: { id: string }) => {
    navigate(`/tasks/${saved.id}`, { replace: true });
  };

  // Phones and tablets show one task on its own screen.
  if (taskId && !split) {
    const backTo = (location.state as { from?: string } | null)?.from || listPath;
    return (
      <div className="sa-page sa-narrow">
        <TaskDetail taskId={taskId} variant="page" backTo={backTo.startsWith('/tasks/') && backTo !== '/tasks/plan' && backTo !== '/tasks/wrap-up' ? listPath : backTo} />
        {mode === 'edit' && <EditForm taskId={taskId} listed={listed} onClose={closeForm} onSaved={formSaved} />}
      </div>
    );
  }

  const weekday = weekdayIndex(today);
  const nothingAtAll = tasksLoaded && tasks.length === 0;
  const filtered = filter !== 'all' || query.trim() !== '';

  return (
    <div className="sa-page">
      <header className="sa-tasks-head">
        <h1>My tasks</h1>
        <div className="sa-tasks-tools">
          {(!phone || searchOpen || query) ? (
            <div className="sa-search">
              <SearchIcon />
              <label htmlFor="task-search" className="visually-hidden">Search tasks</label>
              <input
                id="task-search" ref={searchRef} type="search" placeholder="Search tasks" value={query} autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); setSearchOpen(false); } }}
              />
              {phone && (
                <button type="button" className="sa-iconbtn is-small" aria-label="Close search" onClick={() => { setQuery(''); setSearchOpen(false); }}>
                  <CloseIcon size={18} />
                </button>
              )}
            </div>
          ) : (
            <button type="button" className="sa-iconbtn" aria-label="Search tasks" onClick={() => setSearchOpen(true)}><SearchIcon size={20} /></button>
          )}
          <Link to="/tasks/new" state={{ from: `${location.pathname}${location.search}` }} className="sa-btn is-primary sa-desktop-only"><PlusIcon size={18} /> New task</Link>
        </div>
      </header>

      <p className="sa-week-links">
        <Link to="/tasks/plan">{weekday >= 5 ? 'Plan next week' : 'Plan this week'}</Link>
        <span aria-hidden> · </span>
        <Link to="/tasks/wrap-up">Wrap up the week</Link>
      </p>

      <div className="sa-tasks-bar">
        <div role="tablist" aria-label="Task stage" className="sa-tabs" onKeyDown={onTabKey}>
          {STAGES.map(({ stage: s, label }, index) => (
            <button
              key={s} ref={(el) => { tabRefs.current[index] = el; }} type="button" role="tab" id={`tab-${s}`}
              aria-selected={stage === s} aria-controls="task-panel" tabIndex={stage === s ? 0 : -1} onClick={() => setStage(s)}
            >
              {label} <span className="sa-mono">{counts[s]}</span>
            </button>
          ))}
        </div>
        <div className="sa-chips" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f} type="button" className="sa-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {FILTER_LABEL[f]}{f === 'supporting' && supportingCount > 0 ? ` · ${supportingCount}` : ''}
            </button>
          ))}
        </div>
      </div>

      <div className={`sa-tasks-body${split ? ' is-split' : ''}`}>
        <div id="task-panel" role="tabpanel" aria-labelledby={`tab-${stage}`} className="sa-tasks-list">
          {!tasksLoaded ? (
            <p className="sa-loading" role="status">Loading your tasks…</p>
          ) : nothingAtAll ? (
            <div className="sa-list-empty">
              <h2>Nothing on your list yet</h2>
              <p>Add what you're working on this week, or log something you've already done.</p>
              <div className="sa-list-empty-actions">
                <Link to="/tasks/new" state={{ from: '/tasks' }} className="sa-btn is-primary">New task</Link>
                <Link to="/tasks/plan" className="sa-btn">Plan the week</Link>
              </div>
            </div>
          ) : sections.length === 0 ? (
            <div className="sa-list-empty">
              {filtered ? (
                <>
                  <p>{query.trim() ? <>No {STAGES.find((s) => s.stage === stage)!.label.toLowerCase()} tasks match “{query.trim()}”.</> : 'No tasks match this filter.'}</p>
                  <button type="button" className="sa-btn is-small" onClick={() => { setQuery(''); setFilter('all'); }}>Show all</button>
                </>
              ) : stage === 'active' ? (
                <p>You're all caught up. Nothing active right now.</p>
              ) : stage === 'submitted' ? (
                <p>Nothing waiting for review. When you submit a task, it waits here until it's verified.</p>
              ) : (
                <p>No verified work yet. When your team lead verifies a task, it lands here and counts towards your goals.</p>
              )}
            </div>
          ) : (
            sections.map((section) => (
              <section key={section.key} className="sa-list-section" aria-labelledby={`sec-${section.key}`}>
                <h2 id={`sec-${section.key}`} className={`sa-list-head${section.attention ? ' is-attention' : ''}`}>
                  {section.label} · {section.tasks.length}
                </h2>
                <ul className="sa-list">
                  {section.tasks.map((task) => (
                    <li key={task.id}>
                      <TaskRow task={task} me={me} today={today} stage={stage} selected={split && task.id === selectedId} search={search} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>

        {split && (
          <aside className="sa-tasks-aside" aria-label="Task details">
            {selectedId ? (
              <TaskDetail key={selectedId} taskId={selectedId} variant="aside" backTo={listPath} />
            ) : tasksLoaded && !nothingAtAll ? (
              <p className="sa-aside-empty">Pick a task to see its details.</p>
            ) : null}
          </aside>
        )}
      </div>

      {mode === 'new' && <TaskForm onClose={closeForm} onSaved={formSaved} />}
      {mode === 'edit' && taskId && <EditForm taskId={taskId} listed={listed} onClose={closeForm} onSaved={formSaved} />}
    </div>
  );
}

function TaskRow({ task, me, today, stage, selected, search }: {
  task: ServerTask; me: string; today: string; stage: Stage; selected: boolean; search: string;
}) {
  const state = stateOf(task);
  const supporting = isSupporting(task, me);
  const context = supporting
    ? `Supporting ${firstNameOf(task.assignee?.name, task.assignee?.email) || 'a teammate'}`
    : goalOf(task);
  const overdue = daysOverdue(task, today) > 0;
  const high = (task.priority || '').toUpperCase() === 'HIGH';
  let when;
  if (stage === 'submitted') {
    const at = task.completedAt || task.updatedAt;
    when = <span className="sa-mono">{task.loggedAfterFact ? 'Done' : 'Submitted'} {at ? shortDate(at) : ''}</span>;
  } else if (stage === 'verified') {
    when = <span className="sa-mono">Verified {task.approvedAt ? shortDate(task.approvedAt) : ''}</span>;
  } else {
    when = <span className={overdue ? 'is-overdue' : 'sa-mono'}>{dueText(task, today)}</span>;
  }
  return (
    <Link
      to={{ pathname: `/tasks/${task.id}`, search }}
      state={{ from: `/tasks${search}` }}
      className={`sa-list-row${selected ? ' is-selected' : ''}`}
      aria-current={selected ? 'true' : undefined}
    >
      <span className="sa-list-main">
        <span className="sa-list-title">{task.title}</span>
        <span className="sa-list-meta">
          {context && <>{context} · </>}
          {when}
          {high && stage === 'active' && !overdue && <span className="is-high"> · ● High</span>}
        </span>
      </span>
      <span className={`sa-pill is-${state}`}>{STATE_LABEL[state]}</span>
    </Link>
  );
}

/** Edit needs the task: from the list if it's there, otherwise fetched. */
function EditForm({ taskId, listed, onClose, onSaved }: {
  taskId: string; listed?: ServerTask; onClose: () => void; onSaved: (task: { id: string }) => void;
}) {
  const [task, setTask] = useState<ServerTask | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchTask(taskId).then((t) => !cancelled && setTask(t)).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [taskId]);
  // Wait for the full copy so nothing typed is lost to a late refresh; use the list's copy only if fetching fails.
  const source = task ?? (failed ? listed ?? null : null);
  useEffect(() => {
    if (failed && !source) onClose();
  }, [failed, source, onClose]);
  if (!source) return null;
  // Settled work can't be edited; send people back to the task.
  const state = stateOf(source);
  if (state === 'verified' || state === 'submitted' || state === 'cancelled') {
    return <Redirect onClose={onClose} />;
  }
  return <TaskForm key={source.id} task={source} onClose={onClose} onSaved={onSaved} />;
}

function Redirect({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    onClose();
  }, [onClose]);
  return null;
}
