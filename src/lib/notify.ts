import { setVapidDetails, sendNotification } from 'web-push';
import { after } from 'next/server';
import { query } from './db';

// In-app notifications, plus a pop-up (Web Push) on every device where the user turned
// pop-ups on (mainly the installed app on phones and tablets).
// Server only: imported by server actions, never by client code.

const MAX_BODY = 180;
const errorCode = (e: unknown) => (e as { code?: string } | null)?.code;
const PUSH_TIMEOUT_MS = 10_000;

let vapidReady: boolean | null = null;

/** Are the VAPID keys set? Without them, notifications are saved but no pop-up is sent. */
export function pushConfigured() {
    if (vapidReady !== null) return vapidReady;
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (!publicKey || !privateKey) return (vapidReady = false);
    try {
        setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:noreply@cosmopolitan.edu.ng', publicKey, privateKey);
        vapidReady = true;
    } catch (e) {
        console.error('[push] Invalid VAPID keys:', e);
        vapidReady = false;
    }
    return vapidReady;
}

export interface PushMessage {
    title: string;
    body: string;
    /** opened when the pop-up is tapped */
    url: string;
    /** pop-ups with the same tag replace each other (one per memo) */
    tag?: string;
}

/** Sends a pop-up to every device the user turned pop-ups on. Never throws. */
export async function sendPushToUser(userId: number, message: PushMessage) {
    if (!pushConfigured()) return;
    let subs: { id: number; endpoint: string; p256dh: string; auth: string }[] = [];
    try {
        subs = await query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?', [userId]) as typeof subs;
    } catch (error) {
        if (errorCode(error) !== 'ER_NO_SUCH_TABLE') console.error('[push] Could not load subscriptions:', error);
        return;
    }
    if (subs.length === 0) return;

    const payload = JSON.stringify({
        title: message.title,
        body: message.body.length > MAX_BODY ? `${message.body.slice(0, MAX_BODY - 1)}…` : message.body,
        url: message.url,
        tag: message.tag,
    });

    await Promise.all(subs.map(async sub => {
        try {
            await sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                payload,
                { TTL: 24 * 60 * 60, urgency: 'high', timeout: PUSH_TIMEOUT_MS }
            );
            await query('UPDATE push_subscriptions SET last_success_at = CURRENT_TIMESTAMP WHERE id = ?', [sub.id]);
        } catch (error) {
            const status = (error as { statusCode?: number } | null)?.statusCode;
            // 404 / 410: the app was uninstalled or pop-ups were turned off on that device
            if (status === 404 || status === 410) {
                await query('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]).catch(() => {});
            } else {
                console.error(`[push] Sending to subscription ${sub.id} failed:`, status || (error as Error)?.message || error);
            }
        }
    }));
}

async function pushForNotification(userId: number, memoId: number | null, message: string) {
    let title = 'IMTS';
    let url = '/dashboard';
    if (memoId) {
        try {
            const rows = await query('SELECT uuid, title FROM memos WHERE id = ?', [memoId]) as { uuid: string; title: string }[];
            if (rows[0]) {
                title = `IMTS – ${rows[0].title}`;
                url = `/dashboard/memos/${rows[0].uuid}`;
            }
        } catch { /* keep the generic title and link */ }
    }
    await sendPushToUser(userId, { title, body: message, url, tag: memoId ? `memo-${memoId}` : undefined });
}

/** Runs after the response is sent (falls back to running now outside a request). */
function inBackground(task: () => Promise<void>) {
    try {
        after(task);
    } catch {
        void task();
    }
}

/**
 * Saves an in-app notification (the bell) and sends the same text as a pop-up to the
 * user's devices. The pop-up is sent after the response, so it never slows the action.
 */
export async function createNotification(userId: number, memoId: number | null, message: string) {
    await query('INSERT INTO notifications (user_id, memo_id, message) VALUES (?, ?, ?)', [userId, memoId, message]);
    inBackground(() => pushForNotification(Number(userId), memoId ? Number(memoId) : null, message));
}

/**
 * Sends only the pop-up for a notification row that was saved some other way (inside a
 * database transaction). Call it after the transaction commits.
 */
export function pushNotification(userId: number, memoId: number | null, message: string) {
    inBackground(() => pushForNotification(Number(userId), memoId ? Number(memoId) : null, message));
}
