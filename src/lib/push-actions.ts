'use server';

import { auth } from '@/auth';
import { query } from './db';

export interface BrowserPushSubscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
}

const errorCode = (e: unknown) => (e as { code?: string } | null)?.code;

const validEndpoint = (e: unknown): e is string =>
    typeof e === 'string' && e.length <= 500 && /^https:\/\//.test(e);

/**
 * Remembers this device for pop-ups to the signed-in user. If the device was registered
 * to someone else (another user signed in on it), it moves to the current user.
 */
export async function savePushSubscription(sub: BrowserPushSubscription, userAgent?: string) {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: 'Please sign in again.' };
    if (!validEndpoint(sub?.endpoint) || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') {
        return { success: false, error: 'This device returned an invalid notification registration.' };
    }
    try {
        await query(`
            INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), user_agent = VALUES(user_agent)
        `, [parseInt(session.user.id), sub.endpoint, sub.keys.p256dh.slice(0, 255), sub.keys.auth.slice(0, 255), (userAgent || '').slice(0, 255) || null]);
        return { success: true };
    } catch (error) {
        console.error('savePushSubscription error:', error);
        if (errorCode(error) === 'ER_NO_SUCH_TABLE') return { success: false, error: 'Pop-up notifications are not enabled yet. Ask the administrator to run the latest migration.' };
        return { success: false, error: "We couldn't turn on notifications for this device. Please try again." };
    }
}

/** Stops pop-ups to this device (sign-out, or the user turned them off). */
export async function removePushSubscription(endpoint: string) {
    if (!validEndpoint(endpoint)) return { success: true };
    try {
        // The endpoint is a secret only this device knows, so no session is needed:
        // sign-out calls this while the session is being ended.
        await query('DELETE FROM push_subscriptions WHERE endpoint = ?', [endpoint]);
    } catch (error) {
        if (errorCode(error) !== 'ER_NO_SUCH_TABLE') console.error('removePushSubscription error:', error);
    }
    return { success: true };
}
