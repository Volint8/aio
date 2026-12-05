import { useSyncExternalStore } from 'react';

/** The browser's install prompt (Chrome, Edge, Android). Safari has none: people use Share › Add to Home Screen. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Call once at start-up: the browser offers the prompt only once per page load. */
export function captureInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export type InstallState = {
  /** Already running as an installed app. */
  installed: boolean;
  /** The browser will show its own install dialog. */
  canPrompt: boolean;
  /** iPhone or iPad in Safari: needs Share › Add to Home Screen. */
  needsIosSteps: boolean;
};

let snapshot: InstallState = { installed: false, canPrompt: false, needsIosSteps: false };
const read = (): InstallState => {
  const next = {
    installed: installed || isStandalone(),
    canPrompt: Boolean(deferred),
    needsIosSteps: !deferred && isIos() && !isStandalone(),
  };
  if (next.installed !== snapshot.installed || next.canPrompt !== snapshot.canPrompt || next.needsIosSteps !== snapshot.needsIosSteps) {
    snapshot = next;
  }
  return snapshot;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useInstall(): InstallState & { install: () => Promise<'accepted' | 'dismissed' | 'unavailable'> } {
  const state = useSyncExternalStore(subscribe, read, read);
  const install = async () => {
    const event = deferred;
    if (!event) return 'unavailable' as const;
    await event.prompt();
    const { outcome } = await event.userChoice;
    deferred = null;
    emit();
    return outcome;
  };
  return { ...state, install };
}
