import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import api from '../services/api';
import { isIos, isStandalone } from './install';

/**
 * unsupported   this browser cannot receive push
 * needs-install iPhone or iPad: push only works once Apraizal is added to the Home Screen
 * unavailable   the server has no push keys yet
 * denied        the person blocked notifications for this site
 * off / on      whether this device is subscribed
 */
export type PushStatus = 'checking' | 'unsupported' | 'needs-install' | 'unavailable' | 'denied' | 'off' | 'on';

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

const toKey = (base64: string) => {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return false;
  const view = new Uint8Array(a);
  return view.length === b.length && view.every((value, i) => value === b[i]);
};

let publicKeyPromise: Promise<string | null> | null = null;
const getPublicKey = () => {
  publicKeyPromise ??= api
    .get('/notifications/push/config')
    .then((res) => (res.data?.enabled && typeof res.data.publicKey === 'string' ? res.data.publicKey : null))
    .catch(() => {
      publicKeyPromise = null; // try again next time
      return null;
    });
  return publicKeyPromise;
};

/** The service worker registration, if there is one. Never waits forever (there is none in development). */
const getRegistration = async () => {
  if (!supported()) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (!existing) return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
  ]);
};

let status: PushStatus = 'checking';
const listeners = new Set<() => void>();
const setStatus = (next: PushStatus) => {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
};

/** Works out whether this device gets notifications. */
export async function refreshPushStatus(): Promise<PushStatus> {
  if (!supported()) {
    setStatus(isIos() && !isStandalone() ? 'needs-install' : 'unsupported');
    return status;
  }
  const key = await getPublicKey();
  if (!key) {
    setStatus('unavailable');
    return status;
  }
  if (Notification.permission === 'denied') {
    setStatus('denied');
    return status;
  }
  const registration = await getRegistration();
  if (!registration) {
    setStatus('unsupported');
    return status;
  }
  const subscription = await registration.pushManager.getSubscription();
  setStatus(subscription && Notification.permission === 'granted' ? 'on' : 'off');
  return status;
}

const save = (subscription: PushSubscription) =>
  api.post('/notifications/push/subscribe', { subscription: subscription.toJSON(), timezone: timeZone() });

/** Asks for permission (it must follow a tap) and subscribes this device. Returns the new status. */
export async function enablePush(): Promise<PushStatus> {
  if (!supported()) return refreshPushStatus();
  const key = await getPublicKey();
  if (!key) return refreshPushStatus();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return refreshPushStatus();
  const registration = await getRegistration();
  if (!registration) return refreshPushStatus();

  const applicationServerKey = toKey(key);
  let subscription = await registration.pushManager.getSubscription();
  // A subscription made with old keys would be refused by the push service, so replace it.
  if (subscription && !sameKey(subscription.options?.applicationServerKey, applicationServerKey)) {
    await subscription.unsubscribe().catch(() => undefined);
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  await save(subscription);
  setStatus('on');
  return status;
}

/** Stops notifications on this device only. */
export async function disablePush(): Promise<PushStatus> {
  const registration = await getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api.post('/notifications/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => undefined);
    await subscription.unsubscribe().catch(() => undefined);
  }
  setStatus(supported() ? 'off' : 'unsupported');
  return status;
}

/**
 * Run when someone is signed in: makes sure this device's subscription belongs to them and is current.
 * It never asks for permission; it only renews what the person already allowed.
 */
export async function syncPushSubscription(): Promise<void> {
  try {
    if (!supported() || Notification.permission !== 'granted') return;
    const key = await getPublicKey();
    const registration = await getRegistration();
    if (!key || !registration) return;
    let subscription = await registration.pushManager.getSubscription();
    const applicationServerKey = toKey(key);
    if (subscription && !sameKey(subscription.options?.applicationServerKey, applicationServerKey)) {
      await subscription.unsubscribe().catch(() => undefined);
      subscription = null;
    }
    // Permission is granted but the browser dropped the subscription: make a new one quietly.
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    await save(subscription);
    setStatus('on');
  } catch (err) {
    console.warn('Could not renew notifications on this device', err);
  }
}

/** Called on sign-out so the next person on this device doesn't get the previous person's notifications. */
export async function releasePushOnSignOut(token: string | null): Promise<void> {
  try {
    if (!supported()) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    // The token is passed in because sign-out clears it straight away.
    await api
      .post('/notifications/push/unsubscribe', { endpoint: subscription.endpoint }, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)
      .catch(() => undefined);
    await subscription.unsubscribe().catch(() => undefined);
    setStatus('off');
  } catch {
    // Signing out must never fail because of this.
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Push status for this device, with on/off actions and a busy flag for the button. */
export function usePush() {
  const current = useSyncExternalStore(subscribe, () => status, () => status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (status === 'checking') void refreshPushStatus();
  }, []);

  const run = useCallback(async (action: () => Promise<PushStatus>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      console.error('Notification setting failed', err);
      setError("We couldn't change notifications on this device. Try again.");
      await refreshPushStatus().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    status: current,
    busy,
    error,
    enable: () => run(enablePush),
    disable: () => run(disablePush),
  };
}
