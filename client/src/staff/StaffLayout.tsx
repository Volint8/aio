import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { useInstall } from '../pwa/install';
import { useStaff } from './staffContext';
import { isOpen, stateOf } from './taskModel';
import { initialsOf } from './format';
import { resolveAppLink } from './config';
import { shortDate, teamLeadsOf, teamNamesOf } from './taskDetailModel';
import { TaskFormContext, type TaskFormRequest } from './taskFormContext';
import { useReviewStatus } from './reviewApi';
import TaskForm from './components/TaskForm';
import { lookedAfter, peopleOf, verifyQueue } from './lead/leadModel';

const SYSTEM_TYPES = new Set(['WEEKLY_PLAN', 'WEEKLY_WRAP_UP']);
const fromLabel = (n: { type: string; sender?: { name: string | null; email: string } | null }) =>
  SYSTEM_TYPES.has(n.type) ? 'Apraizal' : n.sender?.name || n.sender?.email || 'Apraizal';

const BellIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#161B22" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" />
  </svg>
);

const NOTIF_HINT = {
  member: 'You’re notified when work is verified or returned, when you get a new task or OKR, and when a review opens.',
  lead: 'You’re notified when your team submits work, adds tasks to OKRs, or sends a self-review.',
  admin: 'You’re notified when team leads submit work, when seats run low and when appraisals are ready.',
};

function Notifications() {
  const { notifications, setNotifications, role } = useStaff();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const unread = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openNote = (n: { id: string; isRead: boolean; link?: string | null }) => {
    if (!n.isRead) {
      setNotifications(notifications.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      api.patch(`/notifications/${n.id}/read`).catch((err) => console.error('Failed to mark notification read', err));
    }
    setOpen(false);
    const target = resolveAppLink(n.link);
    if (target) navigate(target);
  };

  return (
    <div ref={wrapRef}>
      <button
        type="button" className="sa-bell" aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <BellIcon />
        {unread > 0 && <span className="sa-bell-count" aria-hidden>{Math.min(9, unread)}</span>}
      </button>
      {open && (
        <div className="sa-notifs" role="dialog" aria-label="Notifications">
          <p className="sa-notifs-head">NOTIFICATIONS</p>
          <div className="sa-notifs-list">
            {notifications.length === 0 ? (
              <p className="sa-notifs-empty">Nothing yet.</p>
            ) : notifications.slice(0, 20).map((n) => (
              <button key={n.id} type="button" className={`sa-notif${n.isRead ? '' : ' is-unread'}`} onClick={() => openNote(n)}>
                <span className="sa-notif-title">{n.message}</span>
                <span className="sa-notif-sub">{fromLabel(n)} · {shortDate(n.createdAt)}</span>
              </button>
            ))}
          </div>
          <div className="sa-notifs-foot">
            <p className="sa-hint">{NOTIF_HINT[role]}</p>
            <button type="button" className="sa-link is-underline" style={{ marginTop: 6 }} onClick={() => { setOpen(false); navigate('/settings#notif-settings'); }}>
              Notification settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const DISMISS_KEY = 'apraizal.installDismissed';

/** "Install Apraizal on this device": shown in the browser until it's installed or dismissed. */
function InstallBanner() {
  const app = useInstall();
  const { toast } = useStaff();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed || app.installed || (!app.canPrompt && !app.needsIosSteps)) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // The banner comes back next time; nothing else is lost.
    }
    toast('No problem. You can install it any time from Settings.');
  };
  const install = async () => {
    if (app.needsIosSteps) {
      toast('In Safari, tap the Share button, then Add to Home Screen. Apraizal then opens like an app.');
      return;
    }
    toast('Your browser now asks you to confirm the install. Apraizal then opens like an app.');
    await app.install();
  };
  return (
    <div role="region" aria-label="Install the app" className="sa-card sa-install">
      <span aria-hidden="true" className="sa-install-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#E8836B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
      </span>
      <div className="sa-install-text">
        <p>Install Apraizal on this device</p>
        <p className="sa-hint">You're using Apraizal in your browser. Installing adds it to your home screen or dock so you can open it in a tap and get reminders. It's the same account.</p>
      </div>
      <button type="button" className="sa-link" onClick={dismiss}>Not now</button>
      <button type="button" className="sa-btn is-accent is-sm" onClick={install}>Install app</button>
    </div>
  );
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** The "Optimised classic" shell: dark sidebar, top bar with the organisation, bell and avatar. */
export default function StaffLayout({ children }: { children: ReactNode }) {
  const online = useOnline();
  const { user, logout } = useAuth();
  const { org, role, tasks, allTasks } = useStaff();
  const location = useLocation();
  const navigate = useNavigate();
  const me = user?.id || '';
  const [form, setForm] = useState<TaskFormRequest | null>(null);
  const review = useReviewStatus(role === 'admin' ? undefined : org?.id);
  const openCount = useMemo(() => tasks.filter((t) => t.assigneeId === me && isOpen(stateOf(t))).length, [tasks, me]);
  const people = useMemo(() => peopleOf(org), [org]);
  const queueCount = useMemo(() => (role === 'member' ? 0 : verifyQueue(allTasks, people, me, role).length), [allTasks, people, me, role]);
  const displayName = user?.name || user?.email || '';
  const team = teamNamesOf(org, me)[0];
  const leads = teamLeadsOf(org, me).map((l) => l.name);
  const badge = (n: number) => (n > 0 ? String(n) : '');

  const nav = role === 'admin'
    ? [
      { to: '/home', label: 'Dashboard', badge: '' },
      { to: '/team', label: 'Team leads', badge: badge(queueCount) },
      { to: '/teams', label: 'Teams', badge: '' },
      { to: '/people', label: 'People', badge: '' },
      { to: '/goals', label: 'OKRs', badge: '' },
      { to: '/tasks', label: 'Trackers', badge: '' },
      { to: '/appraisals', label: 'Appraisals', badge: '' },
      { to: '/subscription', label: 'Subscription', badge: '' },
      { to: '/settings', label: 'Settings', badge: '' },
    ]
    : [
      { to: '/home', label: 'Dashboard', badge: '' },
      ...(role === 'lead' ? [{ to: '/team', label: 'My Team', badge: badge(queueCount) }] : []),
      { to: '/goals', label: 'OKRs', badge: '' },
      { to: '/tasks', label: 'Trackers', badge: badge(openCount) },
      { to: '/review', label: 'Self-review', badge: review === 'open' && role === 'member' ? 'Open' : '' },
      { to: '/settings', label: 'Settings', badge: '' },
    ];
  const teamsCount = new Set(people.flatMap((p) => p.teamIds)).size;
  const sideInfo = role === 'admin'
    ? ['Organisation admin', `${teamsCount} ${teamsCount === 1 ? 'team' : 'teams'} · ${people.length} people`, 'Add people from People']
    : role === 'lead'
      ? [`Team lead${team ? ` · ${team}` : ''}`, `${lookedAfter(people, me, 'lead').length} people in your team`, 'Role set by your admin']
      : [`Team member${team ? ` · ${team}` : ''}`, leads.length ? `Team lead: ${leads.join(', ')}` : 'No team lead yet', 'Role set by your admin'];
  const isCurrent = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`);

  // The phone menu is open for the page it was opened on, so moving to another page closes it.
  const [menuOn, setMenuOn] = useState<string | null>(null);
  const menuOpen = menuOn === location.pathname;
  const closeMenu = () => setMenuOn(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOn(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const signOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const openForm = useCallback((request: TaskFormRequest) => setForm(request), []);

  return (
    <TaskFormContext.Provider value={openForm}>
      <div className="sa-shell">
        {menuOpen && <button type="button" className="sa-scrim" aria-label="Close menu" tabIndex={-1} onClick={closeMenu} />}
        <aside id="sa-side" className={`sa-side${menuOpen ? ' is-open' : ''}`}>
          <div className="sa-brand">
            <Link to="/home" className="sa-brand-link" aria-label="Apraizal dashboard">
              <img src="/images/image-logo.png" alt="" className="sa-brand-logo" width={32} height={32} />
              <span className="sa-brand-name">Apraizal</span>
            </Link>
            <button type="button" className="sa-side-close" aria-label="Close menu" onClick={closeMenu}>×</button>
          </div>
          <nav aria-label="Main" className="sa-nav">
            {nav.map((n) => (
              <Link key={n.to} to={n.to} onClick={closeMenu} aria-current={isCurrent(n.to) ? 'page' : undefined}>
                {n.label}
                {n.badge && n.badge !== '0' && <span className="sa-nav-badge">{n.badge}</span>}
              </Link>
            ))}
          </nav>
          <div className="sa-side-foot">
            <p>{sideInfo[0]}<br />{sideInfo[1]}<br />{sideInfo[2]}</p>
            <button type="button" className="sa-signout" onClick={signOut}>Sign out</button>
          </div>
        </aside>

        <div className="sa-body">
          <header className="sa-top">
            <button
              type="button" className="sa-menu-btn" aria-label="Open menu" aria-controls="sa-side" aria-expanded={menuOpen}
              onClick={() => setMenuOn(menuOpen ? null : location.pathname)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
            <span className="sa-org" title={org?.name}>{org?.name}</span>
            <Notifications />
            <Link to="/settings" className="sa-avatar" aria-label="Profile and settings">{initialsOf(displayName)}</Link>
          </header>
          {!online && (
            <p className="sa-offline" role="status">You're offline. You can look around, but changes won't save until you're back online.</p>
          )}
          <main className="sa-content" id="main">
            <div className="sa-wrap">
              <InstallBanner />
              {children}
            </div>
          </main>
        </div>
      </div>
      {form && (
        <TaskForm
          key={form.mode === 'edit' ? form.task.id : 'new'}
          request={form}
          onClose={() => setForm(null)}
        />
      )}
    </TaskFormContext.Provider>
  );
}
