import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import api from '../services/api';
import { connectSocket } from '../services/socket';
import { roleOf, StaffContext, type StaffNotification, type StaffOrg, type StaffStatus } from './staffContext';
import { dayKey, isMine, type ServerTask } from './taskModel';
import { useAuth } from '../context/useAuth';

const ORG_KEYS = ['selectedOrgId', 'selectedOrgRole', 'selectedOrgName'] as const;
const clearSelectedOrg = () => ORG_KEYS.forEach((key) => localStorage.removeItem(key));
const errorText = (error: unknown, fallback: string) =>
  (error as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;
const statusOf = (error: unknown) => (error as { response?: { status?: number } })?.response?.status;

/** Picks the person's organisation the same way the dashboard does, then keeps their tasks and notifications fresh. */
export default function StaffProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<StaffStatus>('loading');
  const [error, setError] = useState('');
  const [org, setOrg] = useState<StaffOrg | null>(null);
  const [allTasks, setAllTasks] = useState<ServerTask[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [notifications, setNotifications] = useState<StaffNotification[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [toastMessage, setToastMessage] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);
  const orgId = org?.id;
  const { user } = useAuth();
  const userId = user?.id;

  // Resolve the organisation: the stored one if it is still valid, otherwise the first one the person belongs to.
  useEffect(() => {
    let cancelled = false;
    const resolve = async () => {
      setStatus('loading');
      try {
        let id = localStorage.getItem('selectedOrgId');
        if (id) {
          try {
            const res = await api.get(`/orgs/${id}`);
            if (cancelled) return;
            adopt(res.data);
            return;
          } catch (err) {
            const code = statusOf(err);
            if (code !== 403 && code !== 404) throw err;
            clearSelectedOrg();
            id = null;
          }
        }
        const list = await api.get('/orgs');
        const orgs = Array.isArray(list.data) ? list.data : [];
        if (cancelled) return;
        if (orgs.length === 0) {
          setStatus('no-org');
          return;
        }
        const res = await api.get(`/orgs/${orgs[0].id}`);
        if (cancelled) return;
        adopt(res.data);
        window.dispatchEvent(new Event('selectedOrgChanged'));
      } catch (err) {
        if (cancelled) return;
        setError(errorText(err, 'We could not load your organisation. Check your connection and try again.'));
        setStatus('error');
      }
    };
    const adopt = (data: StaffOrg) => {
      localStorage.setItem('selectedOrgId', data.id);
      localStorage.setItem('selectedOrgRole', data.userRole || '');
      localStorage.setItem('selectedOrgName', data.name || '');
      setOrg(data);
      setStatus('ready');
    };
    resolve();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const refreshTasks = useCallback(async () => {
    if (!orgId) return;
    try {
      const res = await api.get('/tasks', { params: { organizationId: orgId } });
      setAllTasks(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load tasks', err);
    } finally {
      setTasksLoaded(true);
    }
  }, [orgId]);

  /** Fetches the organisation again without the loading screen, after a change to its teams, people or cycle. */
  const refreshOrg = useCallback(async () => {
    if (!orgId) return;
    try {
      const res = await api.get(`/orgs/${orgId}`);
      setOrg(res.data);
    } catch (err) {
      console.error('Failed to refresh the organisation', err);
    }
  }, [orgId]);

  const refreshNotifications = useCallback(async () => {
    if (!orgId) return;
    try {
      const res = await api.get('/notifications/', { params: { organizationId: orgId } });
      setNotifications(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load notifications', err);
    }
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    refreshTasks();
    refreshNotifications();
    const poll = window.setInterval(refreshNotifications, 30000);
    const onFocus = () => {
      if (document.visibilityState !== 'visible') return;
      setToday(dayKey(new Date()));
      refreshTasks();
      refreshNotifications();
    };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
    };
  }, [orgId, refreshTasks, refreshNotifications]);

  // Task events are broadcast to the whole organisation, so they only tell us to ask again.
  useEffect(() => {
    if (!orgId) return;
    const socket = connectSocket(orgId);
    let timer: number | undefined;
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refreshTasks, 400);
    };
    socket.on('task:created', onChange);
    socket.on('task:updated', onChange);
    socket.on('task:deleted', onChange);
    return () => {
      window.clearTimeout(timer);
      socket.off('task:created', onChange);
      socket.off('task:updated', onChange);
      socket.off('task:deleted', onChange);
    };
  }, [orgId, refreshTasks]);

  // Keep "today" right for people who leave the app open overnight.
  useEffect(() => {
    const timer = window.setInterval(() => setToday(dayKey(new Date())), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const toast = useCallback((message: string) => {
    setToastMessage(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMessage(''), 4500);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const tasks = useMemo(() => allTasks.filter((task) => isMine(task, userId)), [allTasks, userId]);
  const role = roleOf(org?.userRole);

  const value = useMemo(
    () => ({
      status, error, org, role, tasks, allTasks, tasksLoaded, notifications, today,
      reload: () => setAttempt((n) => n + 1),
      refreshTasks, refreshNotifications, refreshOrg, setNotifications, toast,
    }),
    [status, error, org, role, tasks, allTasks, tasksLoaded, notifications, today, refreshTasks, refreshNotifications, refreshOrg, toast],
  );

  return (
    <StaffContext.Provider value={value}>
      {children}
      {toastMessage && (
        <div className="sa-toast" role="status">{toastMessage}</div>
      )}
    </StaffContext.Provider>
  );
}
