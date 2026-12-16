'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Download, Share, SquarePlus, X, EllipsisVertical } from 'lucide-react';
import { isIOS, isMobileOrTablet, isStandalone } from '@/lib/pwa-client';

/** Chrome / Edge / Samsung Internet event that lets a page show the install dialog. */
interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'imts.install.dismissedAt';
const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
// Wait this long before suggesting installation, so the page has settled first
const MANUAL_FALLBACK_DELAY_MS = 4000;

type Mode = 'native' | 'ios' | 'manual';

function recentlyDismissed() {
    try {
        const at = Number(localStorage.getItem(DISMISS_KEY));
        return Boolean(at) && Date.now() - at < ASK_AGAIN_AFTER_MS;
    } catch {
        return false;
    }
}

/**
 * On phones and tablets that are not already running the installed app, suggests
 * installing IMTS to the home screen: with the browser's own install dialog where it
 * exists (Android), or with the Add to Home Screen steps on iPhone and iPad.
 */
export default function InstallPrompt() {
    const [mode, setMode] = useState<Mode | null>(null);
    const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

    useEffect(() => {
        if (isStandalone() || !isMobileOrTablet() || recentlyDismissed()) return;

        // iPhone / iPad have no install event: show the steps. Elsewhere this only fires when the
        // browser never offered its own install dialog (beforeinstallprompt below cancels it).
        const ios = isIOS();
        const fallback =
            setTimeout(() => setMode(m => m ?? (ios ? 'ios' : 'manual')), MANUAL_FALLBACK_DELAY_MS);

        const onBeforeInstall = (e: Event) => {
            e.preventDefault(); // show our banner instead of the browser's mini-infobar
            clearTimeout(fallback);
            setInstallEvent(e as BeforeInstallPromptEvent);
            setMode('native');
        };
        const onInstalled = () => setMode(null);
        window.addEventListener('beforeinstallprompt', onBeforeInstall);
        window.addEventListener('appinstalled', onInstalled);
        return () => {
            clearTimeout(fallback);
            window.removeEventListener('beforeinstallprompt', onBeforeInstall);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    if (!mode) return null;

    const dismiss = () => {
        try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
        setMode(null);
    };

    const install = async () => {
        if (!installEvent) return;
        await installEvent.prompt();
        const { outcome } = await installEvent.userChoice;
        setInstallEvent(null);
        if (outcome === 'accepted') setMode(null); else dismiss();
    };

    return (
        <div
            role="dialog"
            aria-label="Install the IMTS app"
            className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
            style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
            <div className="flex items-start gap-3">
                <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="shrink-0 rounded-xl border border-slate-100" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-[#0b2a5b]">Install IMTS on this device</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                        Open memos from your home screen, full-screen, and read recent memos even without internet.
                    </p>
                </div>
                <button type="button" aria-label="Not now" onClick={dismiss} className="-mr-1 -mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                    <X size={16} />
                </button>
            </div>

            {mode === 'native' && (
                <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={dismiss} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">
                        Not now
                    </button>
                    <button type="button" onClick={install} className="flex items-center gap-1.5 rounded-xl bg-[#0b2a5b] px-4 py-2 text-xs font-bold text-white hover:bg-[#1a5aa6]">
                        <Download size={13} /> Install
                    </button>
                </div>
            )}

            {mode === 'ios' && (
                <ol className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <li className="flex items-center gap-2">
                        <span className="font-black text-[#0b2a5b]">1.</span> Tap <Share size={14} className="text-[#1a5aa6]" aria-label="Share" /> <b>Share</b> in Safari&apos;s toolbar.
                    </li>
                    <li className="flex items-center gap-2">
                        <span className="font-black text-[#0b2a5b]">2.</span> Choose <SquarePlus size={14} className="text-[#1a5aa6]" aria-hidden /> <b>Add to Home Screen</b>, then <b>Add</b>.
                    </li>
                </ol>
            )}

            {mode === 'manual' && (
                <p className="mt-3 flex flex-wrap items-center gap-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    Open your browser menu <EllipsisVertical size={14} className="text-[#1a5aa6]" aria-label="menu" /> and choose
                    <b>Install app</b> or <b>Add to Home screen</b>.
                </p>
            )}
        </div>
    );
}
