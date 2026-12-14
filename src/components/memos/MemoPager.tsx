'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseMemoList, readMemoListRaw } from '@/lib/memo-pager';

const INBOX = { listUrl: '/dashboard/tasks?folder=inbox', listLabel: 'Inbox' };
const btn = 'flex items-center gap-1.5 text-sm font-medium px-3 py-2 bg-white border border-slate-200 rounded-xl shadow-sm transition-all';
const enabled = 'text-slate-500 hover:text-[#0b2a5b] hover:border-[#1a5aa6]/40';
const disabled = 'text-slate-300 cursor-not-allowed';
// The list only changes when a list page saves it, before navigating here
const subscribe = () => () => {};

/**
 * Top of an opened memo: "Back to <folder>", and Previous / Next through the list the memo
 * was opened from (keys: k = previous, j = next). A memo opened from elsewhere (an email
 * link, a notification) gets only "Back to Inbox".
 */
export default function MemoPager() {
    const router = useRouter();
    const pathname = usePathname();
    // sessionStorage only exists in the browser (the server render shows just "Back to Inbox")
    const raw = useSyncExternalStore(subscribe, readMemoListRaw, () => null);
    const list = useMemo(() => parseMemoList(raw), [raw]);

    const index = list ? list.hrefs.indexOf(pathname) : -1;
    const inList = index >= 0;
    const prev = inList && index > 0 ? list!.hrefs[index - 1] : null;
    const next = inList && index < list!.hrefs.length - 1 ? list!.hrefs[index + 1] : null;
    const back = inList ? { listUrl: list!.listUrl, listLabel: list!.listLabel } : INBOX;

    useEffect(() => {
        if (prev) router.prefetch(prev);
        if (next) router.prefetch(next);
    }, [prev, next, router]);

    useEffect(() => {
        if (!inList) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
            if (document.querySelector('[role="dialog"]')) return;
            if (e.key === 'k' && prev) router.push(prev);
            else if (e.key === 'j' && next) router.push(next);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [inList, prev, next, router]);

    return (
        <nav aria-label="Memo navigation" className="flex flex-wrap items-center justify-between gap-3">
            <Link href={back.listUrl} className={cn(btn, enabled, 'group')}>
                <ArrowLeft size={16} className="group-hover:-translate-x-0.5 transition-transform" />
                Back to {back.listLabel}
            </Link>

            {inList && (
                <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400 tabular-nums" aria-live="polite">
                        {index + 1} of {list!.hrefs.length}
                    </span>
                    {prev ? (
                        <Link href={prev} title="Previous memo (k)" className={cn(btn, enabled)}>
                            <ChevronLeft size={16} /> <span className="hidden sm:inline">Previous</span>
                        </Link>
                    ) : (
                        <span aria-disabled="true" className={cn(btn, disabled)}>
                            <ChevronLeft size={16} /> <span className="hidden sm:inline">Previous</span>
                        </span>
                    )}
                    {next ? (
                        <Link href={next} title="Next memo (j)" className={cn(btn, enabled)}>
                            <span className="hidden sm:inline">Next</span> <ChevronRight size={16} />
                        </Link>
                    ) : (
                        <span aria-disabled="true" className={cn(btn, disabled)}>
                            <span className="hidden sm:inline">Next</span> <ChevronRight size={16} />
                        </span>
                    )}
                </div>
            )}
        </nav>
    );
}
