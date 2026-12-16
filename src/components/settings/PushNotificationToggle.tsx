'use client';

import { useEffect, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { currentPushState, disablePush, enablePush, type PushState } from '@/lib/push-client';
import { isIOS, isStandalone } from '@/lib/pwa-client';

/** Settings switch: pop-up notifications on the device the user is on now. */
export default function PushNotificationToggle() {
    const [state, setState] = useState<PushState | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => { currentPushState().then(setState); }, []);

    const on = state === 'on';
    const toggle = async () => {
        setBusy(true);
        try {
            if (on) {
                await disablePush();
                toast.success('Notifications are off on this device.');
            } else {
                await enablePush();
                toast.success('Notifications are on for this device.');
            }
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "We couldn't change notifications on this device.");
        } finally {
            setState(await currentPushState());
            setBusy(false);
        }
    };

    const note = state === null ? '' :
        state === 'unsupported' ? (isIOS() && !isStandalone()
            ? 'On iPhone and iPad, install IMTS to your home screen (Share → Add to Home Screen), then turn this on from the app.'
            : 'This browser cannot show notifications.') :
        state === 'unconfigured' ? 'Notifications are not set up on the server yet.' :
        state === 'denied' ? 'Notifications are blocked for IMTS. Allow them in your device or browser settings, then come back here.' :
        'A pop-up when a memo is sent to you or moves to the next step, even when the app is closed.';

    const disabled = busy || state === null || state === 'unsupported' || state === 'unconfigured' || state === 'denied';

    return (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-blue-100 bg-blue-50/40 p-5">
            <div className="flex items-start gap-3">
                <BellRing size={18} className="mt-0.5 shrink-0 text-[#1a5aa6]" />
                <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900">Pop-up notifications on this device</h4>
                    <p className="text-xs font-semibold text-slate-500">{note}</p>
                </div>
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label="Pop-up notifications on this device"
                onClick={toggle}
                disabled={disabled}
                className={cn('flex h-6 w-12 shrink-0 items-center rounded-full p-1 transition-all disabled:opacity-50', on ? 'bg-blue-600' : 'bg-slate-200')}
            >
                {busy
                    ? <Loader2 size={14} className={cn('animate-spin', on ? 'ml-auto text-white' : 'text-slate-500')} />
                    : <span className={cn('h-4 w-4 rounded-full bg-white shadow-sm transition-all', on ? 'translate-x-6' : 'translate-x-0')} />}
            </button>
        </div>
    );
}
