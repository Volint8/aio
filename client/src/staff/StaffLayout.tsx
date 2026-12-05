import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { useStaff } from './staffContext';
import { countByStage } from './taskModel';
import { initialsOf } from './format';
import { resolveAppLink } from './config';
import { usePush } from '../pwa/push';
import { BellIcon, GoalsIcon, HomeIcon, PlusIcon, ReviewIcon, TasksIcon } from './icons';


const when = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

const SYSTEM_TYPES = new Set(['WEEKLY_PLAN', 'WEEKLY_WRAP_UP']);
const fromLabel = (n: { type: string; sender?: { name: string | null; email: string } | null }) =>
  SYSTEM_TYPES.has(n.type) ? 'Apraizal' : n.sender?.name || n.sender?.email || 'Apraizal';

/** Offers notifications on this device, inside the panel where people already look for them. */
function PushOffer() {
  const { status, busy, error, enable } = usePush();
  if (status === 'off') {
    return (
      <div className="sa-push-offer">
        <p>Get these on this device too, even when Apraizal is closed.</p>
        <button type="button" className="sa-btn is-dark is-small" onClick={enable} disabled={busy}>{busy ? 'Turning on…' : 'Turn on'}</button>
        {error && <p className="sa-push-error" role="alert">{error}</p>}
      </div>
    );
  }
  if (status === 'needs-install') {
    return (
      <div className="sa-push-offer">
        <p>To get notifications on iPhone or iPad, add Apraizal to your Home Screen: tap Share, then Add to Home Screen.</p>
      </div>
    );
  }
  return null;
}

function Notifications({ placement }: { placement: 'sidebar' | 'topbar' }) {
  const { notifications, setNotifications, org } = useStaff();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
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

  const navigate = useNavigate();

  const markRead = async (id: string) => {
    setNotifications(notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await api.patch(`/notifications/${id}/read`);
    } catch (err) {
      console.error('Failed to mark notification read', err);
    }
  };

  const openNote = (n: { id: string; isRead: boolean; link?: string | null }) => {
    if (!n.isRead) void markRead(n.id);
    const target = resolveAppLink(n.link);
    if (target) {
      setOpen(false);
      navigate(target);
    }
  };

  const markAllRead = async () => {
    if (!org || unread === 0) return;
    setBusy(true);
    try {
      await api.patch('/notifications/read-all', { organizationId: org.id });
      setNotifications(notifications.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      console.error('Failed to mark notifications read', err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`sa-bell-wrap at-${placement}`} ref={wrapRef}>
      <button
        type="button"
        className="sa-iconbtn"
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <BellIcon />
        {unread > 0 && <span className="sa-badge" aria-hidden />}
      </button>
      {open && (
        <div className="sa-panel" role="dialog" aria-label="Notifications">
          <div className="sa-panel-head">
            <span className="sa-title">NOTIFICATIONS</span>
            <button type="button" className="sa-linkbtn" onClick={markAllRead} disabled={busy || unread === 0}>Mark all read</button>
          </div>
          <PushOffer />
          {notifications.length === 0 ? (
            <p className="sa-empty">Nothing yet. You'll hear here when work is verified or returned.</p>
          ) : (
            notifications.map((n) => (
              <button key={n.id} type="button" className={`sa-note${n.isRead ? '' : ' is-unread'}`} onClick={() => openNote(n)}>
                <span className="sa-msg">{n.message}</span>
                <span className="sa-meta">{fromLabel(n)} · {when(n.createdAt)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const NAV = [
  { to: '/home', label: 'Home', Icon: HomeIcon },
  { to: '/tasks', label: 'Tasks', Icon: TasksIcon },
  { to: '/goals', label: 'Goals', Icon: GoalsIcon },
  { to: '/review', label: 'Review', Icon: ReviewIcon },
] as const;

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

export default function StaffLayout({ children }: { children: ReactNode }) {
  const online = useOnline();
  const { user } = useAuth();
  const { org, tasks } = useStaff();
  const location = useLocation();
  const navigate = useNavigate();
  const activeCount = useMemo(() => countByStage(tasks).active, [tasks]);
  const displayName = user?.name || user?.email || '';
  const initials = initialsOf(displayName);
  const isCurrent = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`);
  const newTask = () => navigate('/tasks/new', { state: { from: `${location.pathname}${location.search}` } });
  // One task on its own screen: on phones it gets the whole screen, with its own action bar instead of the tabs.
  const focus = /^\/tasks\/(?!plan$|wrap-up$|new$)[^/]+(\/edit)?$/.test(location.pathname) || location.pathname === '/tasks/new';

  return (
    <div className={`sa-shell${focus ? ' is-focus' : ''}`}>
      <aside className="sa-sidebar">
        <div className="sa-side-head">
          <Link to="/home" className="sa-logo">Apraizal<span>.</span></Link>
          <Notifications placement="sidebar" />
        </div>
        {org?.name && <p className="sa-org" title={org.name}>{org.name}</p>}
        <nav aria-label="Main" className="sa-sidenav">
          {NAV.map(({ to, label, Icon }) => (
            <Link key={to} to={to} aria-current={isCurrent(to) ? 'page' : undefined}>
              <Icon size={20} />
              {label}
              {to === '/tasks' && activeCount > 0 && <span className="sa-count" aria-label={`${activeCount} active`}>{activeCount}</span>}
            </Link>
          ))}
        </nav>
        <Link to="/settings" className="sa-me" aria-current={isCurrent('/settings') ? 'page' : undefined}>
          <span className="sa-avatar" aria-hidden>{initials}</span>
          <span>
            <span className="sa-name">{displayName}</span>
            <span className="sa-sub">Profile &amp; settings</span>
          </span>
        </Link>
      </aside>

      <div className="sa-main">
        <header className="sa-topbar">
          <Link to="/home" className="sa-logo">Apraizal<span>.</span></Link>
          <div className="sa-topbar-tools">
            <Notifications placement="topbar" />
            <Link to="/settings" className="sa-avatar is-dark" aria-label="Profile and settings">{initials}</Link>
          </div>
        </header>
        {!online && (
          <p className="sa-offline" role="status">You're offline. You can look around, but changes won't save until you're back online.</p>
        )}
        <main className="sa-content" id="main">{children}</main>
      </div>

      <button type="button" className="sa-fab" aria-label="New task" onClick={newTask}><PlusIcon /></button>

      <nav aria-label="Main" className="sa-tabbar">
        {NAV.map(({ to, label, Icon }) => (
          <Link key={to} to={to} aria-current={isCurrent(to) ? 'page' : undefined}>
            <Icon />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
