'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Landmark, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import CommentEditor from '@/components/memos/CommentEditor';
import { commentToPlainText } from '@/lib/rich-text';

const naira = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const toKobo = (s: string) => {
    const n = Number(s.replace(/,/g, '').trim());
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

export interface SendToAccountantValues {
    approvedAmount: string;
    /** Rich text (HTML), or '' when empty */
    remark: string;
}

const REMARK_MAX_CHARS = 1000;

/**
 * Asks the approver how much of the requested amount is approved, and for an optional remark,
 * before a memo goes to the Accountant. The approved amount becomes the total owed in the
 * finance queue. When the memo has no budget items, the amount is optional.
 */
export default function SendToAccountantModal({
    isOpen,
    onClose,
    onConfirm,
    memoTitle,
    requestedAmount,
    title = 'Send to Accountant',
    confirmText = 'Send to Accountant',
    description,
    isLoading = false,
}: {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (values: SendToAccountantValues) => void;
    memoTitle: string;
    /** The memo's budget items total, or null/0 when it has none */
    requestedAmount: number | null;
    title?: string;
    confirmText?: string;
    description?: string;
    isLoading?: boolean;
}) {
    const hasRequest = !!requestedAmount && requestedAmount > 0;
    const [amount, setAmount] = useState(hasRequest ? String(requestedAmount) : '');
    const [remark, setRemark] = useState('');

    if (!isOpen) return null;

    const approvedK = amount.trim() ? toKobo(amount) : null;
    const requestedK = hasRequest ? Math.round(requestedAmount! * 100) : null;
    const invalid = approvedK !== null && (Number.isNaN(approvedK) || approvedK <= 0);
    const over = approvedK !== null && requestedK !== null && approvedK > requestedK;
    const missing = hasRequest && approvedK === null;
    const partial = !invalid && !over && approvedK !== null && requestedK !== null && approvedK < requestedK;
    const remarkChars = remark ? commentToPlainText(remark).length : 0;
    const remarkTooLong = remarkChars > REMARK_MAX_CHARS;
    const blocked = invalid || over || missing || remarkTooLong;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (blocked || isLoading) return;
        onConfirm({ approvedAmount: amount.trim(), remark });
    };

    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="send-acct-title">
            <form onSubmit={submit} className="relative w-[90vw] md:w-[75vw] max-h-[92vh] overflow-y-auto bg-white rounded-2xl shadow-2xl p-5 md:p-8 space-y-5 animate-in zoom-in-95 duration-200">
                <button type="button" onClick={onClose} disabled={isLoading} aria-label="Close" className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                    <X size={18} />
                </button>

                <div className="flex items-start gap-3 pr-8">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                        <Landmark size={18} />
                    </div>
                    <div className="min-w-0">
                        <h2 id="send-acct-title" className="text-lg font-display text-[#0b2a5b]">{title}</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {description ?? `"${memoTitle}" will be marked as approved by you and placed in the Accountant's finance queue for processing.`}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Amount requested</p>
                        <p className="mt-1 text-base font-black text-slate-800">{hasRequest ? naira(requestedAmount!) : '—'}</p>
                        {!hasRequest && <p className="text-[10px] text-slate-400 font-medium">This memo has no budget items.</p>}
                    </div>
                    <label className="block rounded-xl border border-slate-200 px-4 py-3 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15">
                        <span className="block text-[9px] font-black uppercase tracking-widest text-slate-500">
                            Amount approved (₦){!hasRequest && <span className="normal-case tracking-normal font-semibold text-slate-400"> · optional</span>}
                        </span>
                        <input
                            autoFocus
                            inputMode="decimal"
                            value={amount}
                            onChange={e => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
                            placeholder={hasRequest ? String(requestedAmount) : 'e.g. 450000'}
                            aria-invalid={invalid || over || missing}
                            className="mt-1 w-full bg-transparent text-base font-black text-slate-800 outline-none"
                        />
                    </label>
                </div>

                {hasRequest && (
                    <div className="flex flex-wrap gap-2">
                        {[100, 75, 50].map(pct => (
                            <button
                                key={pct}
                                type="button"
                                onClick={() => setAmount(String(Math.round(requestedAmount! * pct) / 100))}
                                className="px-2.5 py-1 rounded-md border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-50 hover:text-[#0b2a5b]"
                            >
                                {pct === 100 ? 'Full amount' : `${pct}%`}
                            </button>
                        ))}
                    </div>
                )}

                <p className={cn('text-[11px] font-semibold -mt-2', over || invalid || missing ? 'text-rose-600' : partial ? 'text-amber-700' : 'text-slate-400')}>
                    {invalid ? 'Enter the amount as a number greater than zero.'
                        : over ? `The approved amount cannot be more than the ${naira(requestedAmount!)} requested.`
                        : missing ? 'Enter how much of the requested amount you approve.'
                        : partial ? `Part approval: ${naira(approvedK! / 100)} of ${naira(requestedK! / 100)} (${Math.round((approvedK! / requestedK!) * 100)}%). The Accountant will pay only the approved amount.`
                        : approvedK !== null ? 'The Accountant will pay this amount.'
                        : 'Leave empty if there is no amount to approve; the Accountant will set it.'}
                </p>

                <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                        <span className="block text-[9px] font-black uppercase tracking-widest text-slate-500">Remark for the Accountant (optional)</span>
                        <span className={cn('text-[10px] font-semibold tabular-nums', remarkTooLong ? 'text-rose-600' : 'text-slate-400')}>
                            {remarkChars.toLocaleString()} / {REMARK_MAX_CHARS.toLocaleString()}
                        </span>
                    </div>
                    <CommentEditor
                        value={remark}
                        onChange={setRemark}
                        placeholder={partial ? 'e.g. Approved for 2 laptops only; the printer is deferred to next quarter.' : 'e.g. Pay directly to the vendor; release before Friday.'}
                        contentClassName="[&_.comment-editor]:min-h-[220px] md:[&_.comment-editor]:min-h-[260px] [&_.comment-editor]:max-h-[45vh]"
                    />
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
                    <button type="button" onClick={onClose} disabled={isLoading} className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold uppercase tracking-widest">
                        Cancel
                    </button>
                    <button type="submit" disabled={blocked || isLoading} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white text-xs font-bold uppercase tracking-widest disabled:opacity-50">
                        {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Landmark size={14} />}
                        {confirmText}
                    </button>
                </div>
            </form>
        </div>,
        document.body
    );
}
