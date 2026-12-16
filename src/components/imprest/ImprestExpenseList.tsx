'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { deleteImprestExpense, reviewImprestExpense } from '@/lib/imprest-actions';
import ConfirmationModal from '@/components/ui/ConfirmationModal';
import EvidenceFiles from '@/components/imprest/EvidenceFiles';
import ImprestExpenseForm from '@/components/imprest/ImprestExpenseForm';
import type { ImprestExpense, ImprestExpenseStatus } from '@/lib/imprest';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (ymd: string) => formatDate(`${ymd}T12:00:00`);

export function StatusBadge({ status }: { status: ImprestExpenseStatus }) {
    return (
        <span className={cn(
            'inline-block text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md border',
            status === 'Approved' && 'bg-emerald-50 border-emerald-200 text-emerald-700',
            status === 'Pending' && 'bg-amber-50 border-amber-200 text-amber-700',
            status === 'Rejected' && 'bg-rose-50 border-rose-200 text-rose-700',
        )}>
            {status === 'Pending' ? 'Awaiting review' : status}
        </span>
    );
}

/** Small dialog asking the Accountant why an entry is rejected (plain text, shown to the manager). */
function RejectDialog({ onCancel, onConfirm, busy }: { onCancel: () => void; onConfirm: (reason: string) => void; busy: boolean }) {
    const [reason, setReason] = useState('');
    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="reject-title">
            <div className="modal-panel bg-white rounded-2xl shadow-2xl p-5 space-y-3">
                <h2 id="reject-title" className="text-sm font-black text-[#0b2a5b]">Reject this expense?</h2>
                <p className="text-xs text-slate-500">The Imprest Manager will see your reason and can correct the entry and send it back for review.</p>
                <textarea
                    autoFocus
                    rows={4}
                    maxLength={500}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder="e.g. The receipt total (₦3,500) does not match the amount entered (₦4,500). Attach the correct receipt."
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400 outline-none resize-y"
                />
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onCancel} disabled={busy} className="px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-100">Cancel</button>
                    <button
                        type="button"
                        onClick={() => onConfirm(reason)}
                        disabled={busy || reason.trim().length < 5}
                        className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase tracking-widest disabled:opacity-50"
                    >
                        {busy ? 'Rejecting…' : 'Reject'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}

/**
 * Expenses recorded against an imprest, each with its status, review note and evidence.
 * The manager can correct or remove Pending/Rejected entries; Finance can approve or reject
 * Pending entries (and remove any entry).
 */
export default function ImprestExpenseList({
    imprestId,
    expenses,
    balance,
    isManager,
    canReview,
    emptyText = 'No spending has been recorded yet.',
}: {
    imprestId: number;
    expenses: ImprestExpense[];
    balance: number;
    isManager: boolean;
    canReview: boolean;
    emptyText?: string;
}) {
    const router = useRouter();
    const [editingId, setEditingId] = useState<number | null>(null);
    const [toDelete, setToDelete] = useState<number | null>(null);
    const [rejecting, setRejecting] = useState<number | null>(null);
    const [busy, setBusy] = useState<number | null>(null);

    const review = async (id: number, decision: 'Approved' | 'Rejected', note?: string) => {
        setBusy(id);
        try {
            const res = await reviewImprestExpense(id, decision, note);
            if (res.success) {
                toast.success(decision === 'Approved' ? 'Expense approved.' : 'Expense rejected. The Imprest Manager has been told why.');
                setRejecting(null);
                router.refresh();
            } else {
                toast.error(res.error);
            }
        } catch {
            toast.error("We couldn't save the review. Please try again.");
        } finally {
            setBusy(null);
        }
    };

    const confirmDelete = async () => {
        if (toDelete === null) return;
        setBusy(toDelete);
        try {
            const res = await deleteImprestExpense(toDelete);
            if (res.success) { toast.success('Entry removed.'); router.refresh(); }
            else toast.error(res.error);
        } catch {
            toast.error("We couldn't remove this entry. Please try again.");
        } finally {
            setBusy(null);
            setToDelete(null);
        }
    };

    if (expenses.length === 0) {
        return <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-[11px] font-medium text-slate-500">{emptyText}</p>;
    }

    return (
        <div className="space-y-3">
            {expenses.map(e => {
                const canChange = isManager && e.status !== 'Approved';
                if (editingId === e.id) {
                    return (
                        <ImprestExpenseForm
                            key={e.id}
                            imprestId={imprestId}
                            // The entry's own amount is already counted in the balance unless it was rejected
                            available={balance + (e.status === 'Pending' ? e.amount : 0)}
                            editing={e}
                            onDone={() => setEditingId(null)}
                        />
                    );
                }
                return (
                    <article
                        key={e.id}
                        className={cn(
                            'rounded-xl border bg-white p-4',
                            e.status === 'Rejected' ? 'border-rose-200' : e.status === 'Pending' ? 'border-amber-200' : 'border-slate-200'
                        )}
                    >
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <StatusBadge status={e.status} />
                                    <span className="text-[11px] font-bold text-slate-500">{day(e.date)}</span>
                                    <span className="text-[11px] font-semibold text-slate-400">· {e.category}</span>
                                    {e.receiptRef && <span className="text-[10px] font-mono text-slate-400">· Receipt {e.receiptRef}</span>}
                                </div>
                                <p className="mt-1.5 text-xs font-medium text-slate-700 whitespace-pre-line break-words">{e.description}</p>
                            </div>
                            <p className={cn('text-base font-black shrink-0', e.status === 'Rejected' ? 'text-slate-300 line-through' : 'text-rose-700')}>{formatNGN(e.amount)}</p>
                        </div>

                        {e.status === 'Rejected' && e.reviewNote && (
                            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                                <p className="text-[9px] font-black uppercase tracking-widest text-rose-600">
                                    Rejected{e.reviewerName ? ` by ${e.reviewerName}` : ''}{e.reviewedAt ? ` on ${formatDate(e.reviewedAt)}` : ''}
                                </p>
                                <p className="text-xs font-medium text-rose-900 mt-0.5 whitespace-pre-line">{e.reviewNote}</p>
                            </div>
                        )}
                        {e.status === 'Approved' && e.reviewedAt && (
                            <p className="mt-2 text-[10px] font-semibold text-emerald-700">
                                Approved{e.reviewerName ? ` by ${e.reviewerName}` : ''} on {formatDate(e.reviewedAt)}
                            </p>
                        )}

                        <EvidenceFiles files={e.files} className="mt-3" />

                        {(canChange || canReview) && (
                            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                                {/* Separation of duties: the server also refuses a review of one's own spending */}
                                {canReview && isManager && e.status === 'Pending' && (
                                    <p className="mr-auto text-[11px] font-semibold text-amber-700">
                                        You manage this imprest, so another Finance officer must approve or reject this entry.
                                    </p>
                                )}
                                {canChange && (
                                    <button type="button" onClick={() => setEditingId(e.id)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-widest">
                                        <Pencil size={12} /> {e.status === 'Rejected' ? 'Correct & resubmit' : 'Edit'}
                                    </button>
                                )}
                                {(canChange || canReview) && (
                                    <button type="button" onClick={() => setToDelete(e.id)} disabled={busy === e.id} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 text-[10px] font-black uppercase tracking-widest">
                                        <Trash2 size={12} /> Remove
                                    </button>
                                )}
                                {canReview && !isManager && e.status === 'Pending' && (
                                    <>
                                        <button type="button" onClick={() => setRejecting(e.id)} disabled={busy === e.id} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">
                                            <X size={12} /> Reject
                                        </button>
                                        <button type="button" onClick={() => review(e.id, 'Approved')} disabled={busy === e.id} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-widest disabled:opacity-50">
                                            <Check size={12} /> {busy === e.id ? 'Saving…' : 'Approve'}
                                        </button>
                                    </>
                                )}
                            </div>
                        )}
                    </article>
                );
            })}

            {rejecting !== null && (
                <RejectDialog busy={busy === rejecting} onCancel={() => setRejecting(null)} onConfirm={reason => review(rejecting, 'Rejected', reason)} />
            )}
            <ConfirmationModal
                isOpen={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Remove this entry?"
                description="The entry and its evidence are removed, and its amount goes back into the balance in hand. The removal is kept in the audit trail."
                confirmText="Remove"
                isLoading={toDelete !== null && busy === toDelete}
            />
        </div>
    );
}
