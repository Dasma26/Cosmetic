import { api } from './api';

/** Notifications push du navigateur (Web Push + VAPID, service worker /sw.js) */

export type PushState = 'unsupported' | 'denied' | 'off' | 'on' | 'unavailable';

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function currentPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    return sub ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error('Ce navigateur ne gère pas les notifications push.');
  const key = await api.get<{ publicKey: string | null; enabled: boolean }>('/notifications/push/public-key');
  if (!key.enabled || !key.publicKey) throw new Error("Les notifications push ne sont pas encore configurées sur la boutique.");
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Autorisation refusée par le navigateur.');
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.publicKey) as unknown as BufferSource }));
  const json = sub.toJSON();
  await api.post('/notifications/push/subscribe', { endpoint: json.endpoint, keys: json.keys });
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.post('/notifications/push/unsubscribe', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}
