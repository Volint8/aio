import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { compareTasks, stateOf, type ServerTask } from '../taskModel';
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
import AlertModal from '../lead/AlertModal';
import type { AlertRequest } from '../lead/leadText';
import { fetchTeams, useLoad, type Team } from '../lead/leadApi';
import { peopleOf, teamsOf } from '../lead/leadModel';

const NO_TEAMS: Team[] = [];
const PAGE_SIZE = 10;
/** The task added last comes first, so a new task is at the top of the table. */
const newestFirst = (a: ServerTask, b: ServerTask) => {
  const ca = a.createdAt || '';
  const cb = b.createdAt || '';
  return ca === cb ? compareTasks(a, b) : ca < cb ? 1 : -1;
};

const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" style={{ color: 'var(--muted)' }} strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
  </svg>
);

/**
 * Task Tracker: the four counts, eight tabs, search, priority, and a table of tasks with a ··· menu on each. An admin
 * sees every task in the organisation instead, filtered by team, and can send alerts.
 */
export default function Tracker() {
  const { user } = useAuth();
  const { org, role, tasks: ownTasks, allTasks, tasksLoaded, today } = useStaff();
  const admin = role === 'admin';
  const teams = useLoad(admin ? fetchTeams : null, org?.id, NO_TEAMS);
  const summaries = useMemo(() => teamsOf(teams.data), [teams.data]);
  const [teamId, setTeamId] = useState('');
  const [alertOpen, setAlertOpen] = useState(false);
  const inTeam = useMemo(() => new Set(summaries.find((t) => t.id === teamId)?.peopleIds || []), [summaries, teamId]);
  const tasks = useMemo(
    () => (admin ? allTasks.filter((t) => !teamId || (t.assigneeId && inTeam.has(t.assigneeId))) : ownTasks),
    [admin, allTasks, ownTasks, teamId, inTeam],
  );
  const tabs = admin ? TABS.filter((t) => t.key !== 'mine' && t.key !== 'supporting') : TABS;
  const openForm = useTaskForm();
  const { run, busyId } = useTaskAction();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState<'' | Priority>('');
  const me = user?.id || '';
  const parsed = parseTab(params.get('tab'));
  const tab = admin && (parsed === 'mine' || parsed === 'supporting') ? 'all' : parsed;
  const reviewer = reviewerName(org, me);
  const own = useMemo(() => (admin ? tasks : tasks.filter((t) => isMineToOwn(t, me))), [admin, tasks, me]);
  const tabDef = TABS.find((t) => t.key === tab)!;
  const stats = focusStats(own, today, admin ? 'team leads' : reviewer).map((s) => (admin && s.tab === 'mine' ? { ...s, tab: 'all' as const } : s));

  const alertChoices = (): AlertRequest[] => {
    const people = peopleOf(org).filter(
        (p) => p.id !== me && p.role !== 'ADMIN'
    );

    return [
        {
            toName: `Everyone in ${org?.name || 'your organisation'}`,
            targets: people.map((p) => ({
                type: 'INDIVIDUAL' as const,
                id: p.id
            }))
        },
        ...summaries.map((team) => ({
            toName: `The ${team.name} team`,
            targets: people
                .filter((p) =>
                    team.peopleIds.includes(p.id) ||
                    p.teamIds.includes(team.id)
                )
                .map((p) => ({
                    type: 'INDIVIDUAL' as const,
                    id: p.id
                }))
        })),
        ...people
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((p) => ({
                toName: p.name,
                targets: [{
                    type: 'INDIVIDUAL' as const,
                    id: p.id
                }]
            }))
    ];
};

  const rows = useMemo(
    () => tasks
      .filter((t) => inTab(t, tab, me, today) && matchesQuery(t, query) && (!priority || priorityOf(t) === priority))
      .sort(newestFirst),
    [tasks, tab, me, today, query, priority],
  );
  // A new tab, team, search or priority starts again from the first page.
  const filterKey = `${tab}|${teamId}|${query}|${priority}`;
  const [paging, setPaging] = useState({ key: filterKey, page: 0 });
  const page = paging.key === filterKey ? paging.page : 0;
  const setPage = (n: number) => setPaging({ key: filterKey, page: n });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const counts = useMemo(() => Object.fromEntries(tabs.map((t) => [t.key, tasks.filter((x) => inTab(x, t.key, me, today)).length])), [tabs, tasks, me, today]);

  const setTab = (key: string) => setParams(key === 'all' ? {} : { tab: key }, { replace: true });

  return (
    <>
      <FocusStats stats={stats} compact />

      <div className="sa-head-row" style={{ marginTop: 22 }}>
        <div>
          <h1 className="sa-serif" style={{ fontSize: 26 }}>{admin ? 'All tasks' : 'Task Tracker'}</h1>
          <p className="sa-hint" style={{ marginTop: 4 }}>
            {admin
              ? `Every task in ${org?.name || 'the organisation'}. Filter by team. Leads verify their teams; you can open anything and send alerts.`
              : role === 'lead' ? 'Your own tasks, and tasks you support. Your team’s tasks are in My Team.' : 'Your tasks, and tasks you support.'}
          </p>
        </div>
        {admin ? (
          <div className="sa-head-action">
            <button type="button" className="sa-btn is-outline" onClick={() => setAlertOpen(true)}>Send Alert</button>
            <p className="sa-hint">Nudge a person, a team or everyone.</p>
          </div>
        ) : (
          <div className="sa-head-action">
            <button type="button" className="sa-btn is-accent" onClick={() => openForm({ mode: 'create' })}>+ New Task</button>
            <p className="sa-hint">{role === 'lead' ? 'Plan your own work, or assign a task to someone.' : 'Plan new work or log work you’ve already done.'}</p>
          </div>
        )}
      </div>

      {admin && summaries.length > 0 && (
        <div className="sa-chip-row" style={{ marginTop: 14 }} role="group" aria-label="Team">
          {[{ id: '', name: 'All teams' }, ...summaries].map((t) => (
            <button key={t.id || 'all'} type="button" className="sa-chip" aria-pressed={teamId === t.id} onClick={() => setTeamId(t.id)}>{t.name}</button>
          ))}
        </div>
      )}

      <div role="tablist" aria-label="Filter tasks" className="sa-tabs">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className="sa-tab" onClick={() => setTab(t.key)}>
            {t.label} <span className="sa-mono">{counts[t.key]}</span>
          </button>
        ))}
      </div>
      <p className="sa-hint" style={{ marginTop: 8 }}>{tabDef.hint}</p>

      <div className="sa-filters">
        <label className="sa-search">
          <SearchIcon />
          <input type="search" aria-label="Search tasks" placeholder={admin ? 'Search task or person…' : 'Search task title…'} value={query} onChange={(e) => setQuery(e.target.value)} />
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
          {shown.map((t) => {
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
      {pages > 1 && (
        <nav className="sa-pager" aria-label="Task pages">
          <span className="sa-hint">{current * PAGE_SIZE + 1}–{Math.min(rows.length, (current + 1) * PAGE_SIZE)} of {rows.length} tasks</span>
          <div className="sa-pager-btns">
            <button type="button" className="sa-btn is-sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i} type="button" className={`sa-btn is-sm${i === current ? ' is-dark' : ''}`} aria-current={i === current ? 'page' : undefined}
                aria-label={`Page ${i + 1}`} onClick={() => setPage(i)}
              >{i + 1}</button>
            ))}
            <button type="button" className="sa-btn is-sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
          </div>
        </nav>
      )}
      {alertOpen && <AlertModal choices={alertChoices()} onClose={() => setAlertOpen(false)} />}
    </>
  );
}
