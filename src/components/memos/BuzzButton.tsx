'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BellRing, Loader2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import ModalPortal from '@/components/ui/ModalPortal';
import { sendBuzz } from '@/lib/buzz';
import { BUZZ_NOTE_MAX, buzzWaitText as waitText, type BuzzTargetView } from '@/lib/buzz-shared';
import { cn } from '@/lib/utils';

const STAGE_TEXT: Record<BuzzTargetView['stage'], string> = {
    Approval: 'Awaiting approval',
    Accountant: 'Awaiting payment processing',
    Acknowledgement: 'Awaiting acknowledgement',
    Consultation: 'Awaiting input',
};

/**
 * Buzz: a reminder to the person (or people) the memo is waiting on. Shown to anyone on the
 * memo's route. Each person can be buzzed by the same sender once every 24 hours.
 */
export default function BuzzButton({ memoId, targets }: { memoId: number; targets: BuzzTargetView[] }) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<number | null>(null);
    const [note, setNote] = useState('');
    const [sending, setSending] = useState(false);

    const available = targets.filter(t => t.waitSeconds === 0);
    const soonest = targets.length > 0 ? Math.min(...targets.map(t => t.waitSeconds)) : 0;
    const allWaiting = available.length === 0;

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !sending) setOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, sending]);

    if (targets.length === 0) return null;

    const openDialog = () => {
        setSelected(available[0]?.userId ?? null);
        setNote('');
        setOpen(true);
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (selected == null) return;
        setSending(true);
        const result = await sendBuzz(memoId, selected, note);
        setSending(false);
        if (result.success) {
            const who = targets.find(t => t.userId === selected)?.name || 'them';
            toast.success(`Buzz sent to ${who}`);
            setOpen(false);
            router.refresh();
        } else {
            toast.error(result.error);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={openDialog}
                disabled={allWaiting}
                title={allWaiting ? `You can buzz again in ${waitText(soonest)}` : 'Remind the person this memo is waiting on'}
                className="flex items-center gap-2 text-sm font-medium text-[#0b2a5b] bg-amber-300 hover:bg-amber-400 px-3.5 py-2 rounded-xl shadow-sm shadow-amber-500/30 transition-all disabled:opacity-60 disabled:hover:bg-amber-300 disabled:cursor-not-allowed"
            >
                <BellRing size={16} />
                {allWaiting ? `Buzz again in ${waitText(soonest)}` : 'Buzz'}
            </button>

            {open && (
                <ModalPortal>
                    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-200">
                        <div className="fixed inset-0 bg-[#0b2a5b]/40 backdrop-blur-sm" onClick={() => !sending && setOpen(false)} />
                        <form
                            onSubmit={submit}
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="buzz-title"
                            className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
                        >
                            <div className="flex items-center gap-3 px-5 h-14 bg-gradient-to-r from-[#0b2a5b] to-[#123a78] text-white border-b-2 border-[#e3ac3a]/80">
                                <span className="w-8 h-8 rounded-full bg-white/10 ring-1 ring-[#e3ac3a]/60 flex items-center justify-center">
                                    <BellRing size={15} className="text-[#f3c86a]" />
                                </span>
                                <h2 id="buzz-title" className="flex-1 text-[15px] font-semibold">Send a buzz</h2>
                                <button type="button" onClick={() => setOpen(false)} disabled={sending} aria-label="Close" className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:bg-white/15 hover:text-white">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                <p className="text-sm text-slate-600">
                                    A buzz reminds the person to act on this memo. They see it when they next open the system.
                                </p>

                                <fieldset className="space-y-2">
                                    <legend className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                                        {targets.length > 1 ? 'Who to buzz' : 'Buzzing'}
                                    </legend>
                                    {targets.map(t => {
                                        const waiting = t.waitSeconds > 0;
                                        return (
                                            <label
                                                key={t.userId}
                                                className={cn(
                                                    'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors',
                                                    waiting ? 'border-slate-200 bg-slate-50 opacity-70 cursor-not-allowed'
                                                        : selected === t.userId ? 'border-amber-400 bg-amber-50 cursor-pointer'
                                                            : 'border-slate-200 hover:border-amber-300 cursor-pointer'
                                                )}
                                            >
                                                <input
                                                    type="radio"
                                                    name="buzz-target"
                                                    className="accent-amber-500"
                                                    checked={selected === t.userId}
                                                    disabled={waiting}
                                                    onChange={() => setSelected(t.userId)}
                                                />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-sm font-semibold text-[#0b2a5b] truncate">{t.name}</span>
                                                    <span className="block text-xs text-slate-500">
                                                        {STAGE_TEXT[t.stage]}
                                                        {t.count > 0 && ` · buzzed ${t.count}×`}
                                                    </span>
                                                </span>
                                                {waiting && <span className="shrink-0 text-[11px] font-medium text-slate-500">again in {waitText(t.waitSeconds)}</span>}
                                            </label>
                                        );
                                    })}
                                </fieldset>

                                <div>
                                    <label htmlFor="buzz-note" className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Note (optional)</label>
                                    <textarea
                                        id="buzz-note"
                                        value={note}
                                        onChange={e => setNote(e.target.value.slice(0, BUZZ_NOTE_MAX))}
                                        rows={3}
                                        placeholder="e.g. Payment is due to the vendor on Friday."
                                        className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/50 focus:border-amber-400"
                                    />
                                    <p className="text-right text-[11px] text-slate-400">{note.length}/{BUZZ_NOTE_MAX}</p>
                                </div>

                                <div className="flex gap-3">
                                    <button
                                        type="submit"
                                        disabled={sending || selected == null}
                                        className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#0b2a5b] py-3 text-sm font-semibold text-white hover:bg-[#1a5aa6] disabled:opacity-60"
                                    >
                                        {sending ? <Loader2 size={16} className="animate-spin" /> : <BellRing size={16} />}
                                        {sending ? 'Sending…' : 'Send buzz'}
                                    </button>
                                    <button type="button" onClick={() => setOpen(false)} disabled={sending} className="rounded-xl bg-slate-100 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-200">
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </ModalPortal>
            )}
        </>
    );
}
