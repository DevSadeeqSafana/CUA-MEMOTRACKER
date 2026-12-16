'use client';

import { savePushSubscription, removePushSubscription } from '@/lib/push-actions';

// Pop-up notifications on this device: turning them on and off. The pops-ups themselves
// are shown by the service worker (src/pwa/service-worker.js).

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

export type PushState = 'unsupported' | 'unconfigured' | 'denied' | 'on' | 'off';

/** Can this browser receive pop-ups? (On iPhone / iPad only the installed app can.) */
export function isPushSupported() {
    return typeof window !== 'undefined'
        && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function keyToBytes(base64url: string) {
    const padded = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(padded);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
}

/** The service worker registration, or null (it is only registered in production builds). */
async function registration() {
    return (await navigator.serviceWorker.getRegistration('/')) ?? null;
}

export async function currentPushState(): Promise<PushState> {
    if (!isPushSupported()) return 'unsupported';
    if (!VAPID_PUBLIC_KEY) return 'unconfigured';
    if (Notification.permission === 'denied') return 'denied';
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

async function save(sub: PushSubscription) {
    const json = sub.toJSON();
    const res = await savePushSubscription(
        { endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } },
        navigator.userAgent
    );
    if (!res.success) throw new Error(res.error || "We couldn't turn on notifications for this device.");
}

/**
 * Asks for permission (must be called from a tap) and registers this device.
 * Throws an Error with a message for the user when it cannot be turned on.
 */
export async function enablePush() {
    if (!isPushSupported()) throw new Error('This browser cannot show notifications. On iPhone or iPad, install the app to your home screen first.');
    if (!VAPID_PUBLIC_KEY) throw new Error('Notifications are not set up on the server yet.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them for IMTS in your device or browser settings.');
    const reg = await registration();
    if (!reg) throw new Error('Notifications are not available yet. Reload the app and try again.');
    const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) });
    await save(sub);
}

/** Stops pop-ups on this device. */
export async function disablePush() {
    if (!isPushSupported()) return;
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) return;
    await removePushSubscription(sub.endpoint).catch(() => {});
    await sub.unsubscribe().catch(() => {});
}

/** Already allowed on this device: make sure it is registered to the signed-in user. */
export async function refreshPushSubscription() {
    if (!isPushSupported() || !VAPID_PUBLIC_KEY || Notification.permission !== 'granted') return;
    const sub = await (await registration())?.pushManager.getSubscription();
    if (sub) await save(sub).catch(e => console.error('Could not refresh notifications:', e));
}
