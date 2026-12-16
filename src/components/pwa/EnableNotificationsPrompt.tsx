'use client';

import { useEffect, useState } from 'react';
import { BellRing, Loader2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { isStandalone } from '@/lib/pwa-client';
import { currentPushState, enablePush, refreshPushSubscription } from '@/lib/push-client';

const DISMISS_KEY = 'imts.push.dismissedAt';
const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
const SHOW_AFTER_MS = 3000;

/**
 * In the installed app: offers pop-up notifications for memos sent to the user and memos
 * moving on. A button is needed because iPhone and iPad only allow the request after a tap.
 * When pop-ups are already allowed, keeps this device registered to the signed-in user.
 */
export default function EnableNotificationsPrompt({ userId }: { userId: string | null }) {
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            const state = await currentPushState();
            if (cancelled) return;
            if (state === 'on') {
                // Keep this device registered to whoever is signed in now
                void refreshPushSubscription();
                return;
            }
            if (state === 'off' && Notification.permission === 'granted') {
                // Allowed before, but unsubscribed (e.g. another user signed out here): no need to ask again
                enablePush().catch(e => console.error('Could not re-enable notifications:', e));
                return;
            }
            if (state !== 'off' || !isStandalone()) return;
            try {
                const at = Number(localStorage.getItem(DISMISS_KEY));
                if (at && Date.now() - at < ASK_AGAIN_AFTER_MS) return;
            } catch { /* storage unavailable */ }
            setShow(true);
        }, SHOW_AFTER_MS);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [userId]);

    if (!show) return null;

    const dismiss = () => {
        try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
        setShow(false);
    };

    const turnOn = async () => {
        setBusy(true);
        try {
            await enablePush();
            toast.success("Notifications are on. You'll get a pop-up when a memo needs you.");
            setShow(false);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "We couldn't turn on notifications.");
            dismiss();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            role="dialog"
            aria-label="Turn on notifications"
            className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
            style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
            <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0b2a5b]/5 text-[#0b2a5b]">
                    <BellRing size={20} />
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-[#0b2a5b]">Turn on notifications</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                        Get a pop-up on this device when a memo is sent to you or moves to the next step, even when the app is closed.
                    </p>
                </div>
                <button type="button" aria-label="Not now" onClick={dismiss} className="-mr-1 -mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                    <X size={16} />
                </button>
            </div>
            <div className="mt-3 flex justify-end gap-2">
                <button type="button" onClick={dismiss} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">
                    Not now
                </button>
                <button type="button" onClick={turnOn} disabled={busy} className="flex items-center gap-1.5 rounded-xl bg-[#0b2a5b] px-4 py-2 text-xs font-bold text-white hover:bg-[#1a5aa6] disabled:opacity-60">
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <BellRing size={13} />} Turn on
                </button>
            </div>
        </div>
    );
}
