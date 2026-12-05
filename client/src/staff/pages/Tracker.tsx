import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { compareTasks, stateOf } from '../taskModel';
import {
  focusStats, inTab, isMineToOwn, isOverdue, matchesQuery, menuHint, parseTab, PILL_LABEL, PRIORITY_COLOR, priorityOf, TABS,
  timelineText, type Priority,
} from '../tracker';
import { quickActions } from '../taskActions';
import { reviewerName } from '../taskDetailModel';
import { useTaskForm } from '../taskFormContext';
import { useTaskAction } from '../useTaskAction';
import FocusStats from '../components/FocusStats';
import TaskMenu from '../components/TaskMenu';

const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6270" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
  </svg>
);

/** Task Tracker: the four counts, eight tabs, search, priority, and a table of tasks with a ··· menu on each. */
export default function Tracker() {
  const { user } = useAuth();
  const { org, tasks, tasksLoaded, today } = useStaff();
  const openForm = useTaskForm();
  const { run, busyId } = useTaskAction();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState<'' | Priority>('');
  const me = user?.id || '';
  const tab = parseTab(params.get('tab'));
  const reviewer = reviewerName(org, me);
  const own = useMemo(() => tasks.filter((t) => isMineToOwn(t, me)), [tasks, me]);
  const tabDef = TABS.find((t) => t.key === tab)!;

  const rows = useMemo(
    () => tasks
      .filter((t) => inTab(t, tab, me, today) && matchesQuery(t, query) && (!priority || priorityOf(t) === priority))
      .sort(compareTasks),
    [tasks, tab, me, today, query, priority],
  );
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, tasks.filter((x) => inTab(x, t.key, me, today)).length])), [tasks, me, today]);

  const setTab = (key: string) => setParams(key === 'all' ? {} : { tab: key }, { replace: true });

  return (
    <>
      <FocusStats stats={focusStats(own, today, reviewer)} compact />

      <div className="sa-head-row" style={{ marginTop: 22 }}>
        <div>
          <h1 className="sa-serif" style={{ fontSize: 26 }}>Task Tracker</h1>
          <p className="sa-hint" style={{ marginTop: 4 }}>Your tasks, and tasks you support.</p>
        </div>
        <div className="sa-head-action">
          <button type="button" className="sa-btn is-accent" onClick={() => openForm({ mode: 'create' })}>+ New Task</button>
          <p className="sa-hint">Plan new work or log work you’ve already done.</p>
        </div>
      </div>

      <div role="tablist" aria-label="Filter tasks" className="sa-tabs">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className="sa-tab" onClick={() => setTab(t.key)}>
            {t.label} <span className="sa-mono">{counts[t.key]}</span>
          </button>
        ))}
      </div>
      <p className="sa-hint" style={{ marginTop: 8 }}>{tabDef.hint}</p>

      <div className="sa-filters">
        <label className="sa-search">
          <SearchIcon />
          <input type="search" aria-label="Search tasks" placeholder="Search task title…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select aria-label="Priority" className="sa-select" value={priority} onChange={(e) => setPriority(e.target.value as '' | Priority)}>
          <option value="">All priorities</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      <div className="sa-card sa-table-box">
        <div role="table" aria-label="Tasks" className="sa-table">
          <div role="row" className="sa-tr is-head">
            <span role="columnheader">TASK NAME</span>
            <span role="columnheader">OKR</span>
            <span role="columnheader">OWNER</span>
            <span role="columnheader">STATUS</span>
            <span role="columnheader">PRIORITY</span>
            <span role="columnheader">TIMELINE</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>ACTIONS</span>
          </div>
          {rows.map((t) => {
            const state = stateOf(t);
            const pri = priorityOf(t);
            const kr = t.krImpacts?.find((i) => i.okrKeyResult)?.okrKeyResult?.title;
            const owner = t.assigneeId === me ? 'Me' : t.assignee?.name || t.assignee?.email || '—';
            return (
              <div key={t.id} role="row" className="sa-tr">
                <div role="cell">
                  <Link to={`/tasks/${t.id}`} state={{ from: 'track' }} className="sa-cell-title">{t.title}</Link>
                  {t.loggedAfterFact && <span className="sa-hint" style={{ display: 'block' }}>Logged after the fact</span>}
                </div>
                <div role="cell" className="sa-cell-small" title={kr}>{kr || 'General'}</div>
                <div role="cell" style={{ fontSize: 13 }}>{owner}</div>
                <div role="cell"><span className={`sa-pill is-${state}`}>{PILL_LABEL[state]}</span></div>
                <div role="cell" style={{ fontSize: 13 }}><span style={{ color: PRIORITY_COLOR[pri] }} aria-hidden>●</span> {pri}</div>
                <div role="cell" className={`sa-cell-due${isOverdue(t, today) ? ' is-late' : ''}`}>{timelineText(t, today)}</div>
                <div role="cell" className="sa-cell-actions">
                  <TaskMenu
                    actions={quickActions(t, me, today)} state={state} taskTitle={t.title} hint={menuHint(t, me, reviewer)}
                    busy={busyId === t.id} onPick={(action) => void run(t, action)}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {!tasksLoaded ? (
          <p className="sa-loading" style={{ padding: 28, textAlign: 'center' }}>Loading your tasks…</p>
        ) : rows.length === 0 && (
          <p className="sa-no-rows">No tasks here. Try another tab or filter.</p>
        )}
      </div>
    </>
  );
}
