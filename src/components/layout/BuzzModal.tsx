'use client';

import { useEffect, useMemo } from 'react';
import { BellRing, ChevronRight, X } from 'lucide-react';
import ModalPortal from '@/components/ui/ModalPortal';
import type { MyBuzz } from '@/lib/buzz';
import { BUZZ_STAGE_LABEL } from '@/lib/buzz-shared';

function ago(seconds: number) {
    if (seconds < 60) return 'just now';
    const m = Math.floor(seconds / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    return `${d}d ago`;
}

interface MemoGroup {
    memoUuid: string;
    memoTitle: string;
    referenceNumber: string;
    ids: number[];
    latest: MyBuzz;
    /** most recent note, if anyone left one */
    note: string | null;
    senders: string[];
}

/** Groups buzzes by memo; memos with the newest buzz first. */
function groupByMemo(buzzes: MyBuzz[]): MemoGroup[] {
    const groups = new Map<number, MemoGroup>();
    for (const b of buzzes) {
        const g = groups.get(b.memoId);
        if (!g) {
            groups.set(b.memoId, {
                memoUuid: b.memoUuid, memoTitle: b.memoTitle, referenceNumber: b.referenceNumber,
                ids: [b.id], latest: b, note: b.note, senders: [b.fromName],
            });
        } else {
            g.ids.push(b.id);
            if (!g.note && b.note) g.note = b.note;
            if (!g.senders.includes(b.fromName)) g.senders.push(b.fromName);
        }
    }
    return [...groups.values()];
}

interface BuzzModalProps {
    buzzes: MyBuzz[];
    onClose: () => void;
    onOpenMemo: (memoUuid: string, ids: number[]) => void;
}

/** "You've been buzzed": the user's unseen buzzes, one row per memo. */
export default function BuzzModal({ buzzes, onClose, onOpenMemo }: BuzzModalProps) {
    const groups = useMemo(() => groupByMemo(buzzes), [buzzes]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <ModalPortal>
            <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4 animate-in fade-in duration-200">
                <div className="fixed inset-0 bg-[#0b2a5b]/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="buzz-modal-title"
                    className="relative w-full max-w-lg max-h-[85vh] flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
                >
                    <div className="flex items-center gap-3 px-5 h-16 shrink-0 bg-gradient-to-r from-[#0b2a5b] to-[#123a78] text-white border-b-2 border-[#e3ac3a]/80">
                        <span className="w-9 h-9 rounded-full bg-amber-300 text-[#0b2a5b] flex items-center justify-center shadow-md animate-[buzz-wiggle_1s_ease-in-out_2]">
                            <BellRing size={18} />
                        </span>
                        <div className="flex-1 min-w-0">
                            <h2 id="buzz-modal-title" className="text-[16px] font-semibold leading-tight">
                                You&apos;ve been buzzed ({buzzes.length})
                            </h2>
                            <p className="text-xs text-white/70">
                                {groups.length === 1 ? 'A memo is waiting on you.' : `${groups.length} memos are waiting on you.`}
                            </p>
                        </div>
                        <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:bg-white/15 hover:text-white">
                            <X size={16} />
                        </button>
                    </div>

                    <ul className="flex-1 overflow-y-auto divide-y divide-slate-100">
                        {groups.map(g => (
                            <li key={g.memoUuid}>
                                <button
                                    type="button"
                                    onClick={() => onOpenMemo(g.memoUuid, g.ids)}
                                    className="group w-full text-left flex items-start gap-3 px-5 py-4 hover:bg-amber-50/70 focus-visible:bg-amber-50 focus-visible:outline-none transition-colors"
                                >
                                    <span className="mt-0.5 shrink-0 min-w-9 h-9 px-1.5 rounded-xl bg-amber-100 text-amber-800 text-sm font-black flex items-center justify-center" title={`${g.ids.length} buzz${g.ids.length === 1 ? '' : 'es'}`}>
                                        {g.ids.length}×
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold text-[#0b2a5b] group-hover:text-[#1a5aa6] line-clamp-2">{g.memoTitle}</span>
                                        <span className="block mt-0.5 text-[11px] font-medium text-slate-400">{g.referenceNumber}</span>
                                        <span className="block mt-1.5 text-xs text-slate-600">
                                            <span className="font-semibold text-amber-700">{BUZZ_STAGE_LABEL[g.latest.stage]}</span>
                                            {' · '}
                                            {g.ids.length > 1 ? 'latest ' : ''}by {g.latest.fromName}, {ago(g.latest.secondsAgo)}
                                            {g.senders.length > 1 && ` (also ${g.senders.filter(s => s !== g.latest.fromName).join(', ')})`}
                                        </span>
                                        {g.note && (
                                            <span className="block mt-2 text-xs italic text-slate-600 bg-slate-50 border-l-2 border-amber-400 rounded-r-lg px-2.5 py-1.5">
                                                &ldquo;{g.note}&rdquo;
                                            </span>
                                        )}
                                    </span>
                                    <ChevronRight size={18} className="mt-2 shrink-0 text-slate-300 group-hover:text-[#1a5aa6] group-hover:translate-x-0.5 transition-transform" />
                                </button>
                            </li>
                        ))}
                    </ul>

                    <div className="shrink-0 px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/60">
                        <p className="text-xs text-slate-500">Click a memo to open it.</p>
                        <button type="button" onClick={onClose} className="rounded-xl bg-[#0b2a5b] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1a5aa6]">
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </ModalPortal>
    );
}
