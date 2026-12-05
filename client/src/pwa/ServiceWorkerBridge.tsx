import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { resolveAppLink } from '../staff/config';
import { syncPushSubscription } from './push';

/** Lets the service worker open a page in the running app when someone taps a notification,
 *  and keeps this device's notifications pointed at whoever is signed in. */
export default function ServiceWorkerBridge() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === 'navigate' && typeof data.url === 'string') {
        const target = resolveAppLink(data.url);
        if (target) navigate(target);
      } else if (data?.type === 'push-subscription-changed' && localStorage.getItem('token')) {
        void syncPushSubscription();
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);

  useEffect(() => {
    if (userId) void syncPushSubscription();
  }, [userId]);

  return null;
}
