'use client';

import { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { RefreshCw } from 'lucide-react';
import { useVisiblePolling } from '@/hooks/use-visible-polling';
import { clearOfflineData } from '@/lib/pwa-client';

const UPDATE_CHECK_MS = 30 * 60 * 1000;
const LAST_USER_KEY = 'imts.offline.user';

/**
 * Registers the service worker (production only) and offers new versions: when a deploy
 * ships a new worker, a toast asks the user to reload; nothing changes until they do.
 * Also wipes saved pages when a different user signs in on this device.
 */
export default function ServiceWorkerRegister({ userId }: { userId: string | null }) {
    const registration = useRef<ServiceWorkerRegistration | null>(null);

    useEffect(() => {
        if (!userId) return;
        try {
            const last = localStorage.getItem(LAST_USER_KEY);
            if (last && last !== userId) void clearOfflineData();
            localStorage.setItem(LAST_USER_KEY, userId);
        } catch { /* storage unavailable */ }
    }, [userId]);

    useEffect(() => {
        if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;

        let reloadRequested = false;
        const onControllerChange = () => {
            // Only reload when the user asked for the update (not on the first install)
            if (reloadRequested) window.location.reload();
        };
        navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

        const offerUpdate = (worker: ServiceWorker) => {
            toast(t => (
                <div className="flex items-center gap-3">
                    <span className="text-sm">A new version of IMTS is available.</span>
                    <button
                        type="button"
                        onClick={() => {
                            reloadRequested = true;
                            worker.postMessage('SKIP_WAITING');
                            toast.dismiss(t.id);
                        }}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0b2a5b] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1a5aa6]"
                    >
                        <RefreshCw size={12} /> Reload
                    </button>
                </div>
            ), { id: 'app-update', duration: Infinity });
        };

        navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(reg => {
            registration.current = reg;
            // An update was downloaded earlier but not applied yet
            if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
            reg.addEventListener('updatefound', () => {
                const worker = reg.installing;
                worker?.addEventListener('statechange', () => {
                    // "installed" with an existing controller = an update, not the first install
                    if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
                });
            });
        }).catch(e => console.error('Service worker registration failed:', e));

        return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    }, []);

    // Look for a new version when the app comes back to the foreground, and every 30 minutes
    useVisiblePolling(async () => {
        if (navigator.onLine) await registration.current?.update();
    }, UPDATE_CHECK_MS);

    return null;
}
