'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BellRing } from 'lucide-react';
import { getMyBuzzes, markBuzzesSeen, type MyBuzz } from '@/lib/buzz';
import { useVisiblePolling } from '@/hooks/use-visible-polling';
import BuzzModal from './BuzzModal';

// Buzz ids already shown in the window this session (opened a memo from it, so they're not
// all seen yet): the window doesn't pop up again for these, only when a new buzz arrives.
const SHOWN_KEY = 'cua.buzz.shown';

function readShown(): Set<number> {
    try { return new Set(JSON.parse(sessionStorage.getItem(SHOWN_KEY) || '[]')); } catch { return new Set(); }
}
function rememberShown(ids: number[]) {
    try {
        const all = readShown();
        ids.forEach(id => all.add(id));
        sessionStorage.setItem(SHOWN_KEY, JSON.stringify([...all].slice(-500)));
    } catch { /* private mode: the window may show again, which is harmless */ }
}

/**
 * Top bar: unseen buzzes (reminders to act on a memo) with their count. The buzz window
 * opens by itself when there are buzzes the user hasn't been shown yet (after signing in,
 * or when one arrives while they're here), and from this button at any time.
 */
export default function BuzzIndicator() {
    const router = useRouter();
    const [buzzes, setBuzzes] = useState<MyBuzz[]>([]);
    const [open, setOpen] = useState(false);

    const refresh = useCallback(async () => {
        const list = await getMyBuzzes();
        setBuzzes(list);
        if (list.length === 0) { setOpen(false); return; }
        const shown = readShown();
        if (list.some(b => !shown.has(b.id))) setOpen(true);
    }, []);

    // Every 60 seconds while the tab is visible (same cadence as the notification bell)
    useVisiblePolling(refresh, 60000);

    const close = useCallback(() => {
        const ids = buzzes.map(b => b.id);
        rememberShown(ids);
        setOpen(false);
        setBuzzes([]);
        void markBuzzesSeen(ids);
    }, [buzzes]);

    const openMemo = useCallback((memoUuid: string, ids: number[]) => {
        rememberShown(buzzes.map(b => b.id));
        setOpen(false);
        setBuzzes(prev => prev.filter(b => !ids.includes(b.id)));
        void markBuzzesSeen(ids);
        router.push(`/dashboard/memos/${memoUuid}`);
    }, [buzzes, router]);

    if (buzzes.length === 0) return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={`Buzzes, ${buzzes.length} unseen`}
                title="Buzzes: reminders to act on memos"
                className="relative w-11 h-11 flex items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 shadow-sm transition-all"
            >
                <BellRing size={19} className="animate-[buzz-wiggle_1s_ease-in-out_2]" />
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 bg-amber-500 text-white text-[10px] font-black rounded-full border-2 border-white flex items-center justify-center">
                    {buzzes.length > 9 ? '9+' : buzzes.length}
                </span>
            </button>
            {open && <BuzzModal buzzes={buzzes} onClose={close} onOpenMemo={openMemo} />}
        </>
    );
}
