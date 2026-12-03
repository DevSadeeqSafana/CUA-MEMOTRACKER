'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { HandCoins, Plus, Trash2 } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { IMPREST_EXPENSE_SECTIONS } from '@/lib/imprest-categories';
import { addImprestExpense, deleteImprestExpense } from '@/lib/imprest-actions';
import ConfirmationModal from '@/components/ui/ConfirmationModal';
import type { ImprestRecord } from '@/lib/imprest';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayLagos = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
const input = 'w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none';
const th = 'px-4 py-2.5 text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap';
const td = 'px-4 py-2.5 text-xs font-bold text-slate-700';

/**
 * Imprest on a memo: amount given (payments released), each expense recorded against it,
 * and the balance the holder should still have in hand. The holder (and Finance) record spending here.
 */
export default function ImprestPanel({ imprest, canRecord, isHolder }: { imprest: ImprestRecord; canRecord: boolean; isHolder: boolean }) {
    const router = useRouter();
    const [date, setDate] = useState(todayLagos());
    const [category, setCategory] = useState('');
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [receiptRef, setReceiptRef] = useState('');
    const [saving, setSaving] = useState(false);
    const [toDelete, setToDelete] = useState<number | null>(null);
    const [deleting, setDeleting] = useState(false);

    const released = imprest.given > 0;
    const amountNum = Number(amount.replace(/,/g, ''));
    const over = Number.isFinite(amountNum) && Math.round(amountNum * 100) > Math.round(imprest.balance * 100);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!category) { toast.error('Choose the expense head.'); return; }
        if (description.trim().length < 3) { toast.error('Describe what was bought or paid for.'); return; }
        if (!Number.isFinite(amountNum) || amountNum <= 0) { toast.error('Enter the amount spent as a number greater than zero.'); return; }
        if (over) { toast.error(`This is more than the balance in hand (${formatNGN(imprest.balance)}).`); return; }
        setSaving(true);
        try {
            const res = await addImprestExpense(imprest.id, { date, category, description, amount, receiptRef });
            if (res.success) {
                toast.success(`Expense recorded. Balance in hand: ${formatNGN(res.balance)}`);
                setCategory(''); setDescription(''); setAmount(''); setReceiptRef('');
                router.refresh();
            } else {
                toast.error(res.error);
            }
        } catch {
            toast.error("We couldn't save this expense. Please try again.");
        } finally {
            setSaving(false);
        }
    };

    const confirmDelete = async () => {
        if (toDelete === null) return;
        setDeleting(true);
        try {
            const res = await deleteImprestExpense(toDelete);
            if (res.success) { toast.success('Entry removed.'); router.refresh(); }
            else toast.error(res.error);
        } catch {
            toast.error("We couldn't remove this entry. Please try again.");
        } finally {
            setDeleting(false);
            setToDelete(null);
        }
    };

    return (
        <section className="bg-white border border-amber-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-amber-100 bg-amber-50/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <HandCoins size={16} />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700">Imprest</p>
                        <p className="text-sm font-black text-[#0b2a5b]">
                            {isHolder ? 'Record what you spend from this advance' : `Held by ${imprest.holderName}`}
                        </p>
                    </div>
                </div>
                <p className="text-[11px] text-slate-500 font-medium">Marked as imprest on {formatDate(imprest.markedAt)}</p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-4 px-5 py-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">Amount given</p>
                    <p className="text-xs sm:text-base font-black text-slate-800 mt-1 break-all">{formatNGN(imprest.given)}</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-wider text-rose-600">Amount spent</p>
                    <p className="text-xs sm:text-base font-black text-rose-700 mt-1 break-all">{formatNGN(imprest.spent)}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-wider text-emerald-600">Balance in hand</p>
                    <p className="text-xs sm:text-base font-black text-emerald-700 mt-1 break-all">{formatNGN(imprest.balance)}</p>
                </div>
            </div>

            {/* Money released */}
            <div className="px-5 pb-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Money released</p>
                {imprest.releases.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-[11px] font-medium text-slate-500">
                        The Accountant has not released any money on this imprest yet. Spending can be recorded once it is paid.
                    </p>
                ) : (
                    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                        {imprest.releases.map(r => (
                            <div key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                                <div>
                                    <p className="text-sm font-black text-slate-800">{formatNGN(r.amount)}</p>
                                    <p className="text-[11px] text-slate-400 font-medium">Given on {formatDate(r.date)}</p>
                                </div>
                                <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5">{r.voucher}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Retirement entries */}
            <div className="px-5 pb-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Spending recorded ({imprest.expenses.length})</p>
                {imprest.expenses.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-[11px] font-medium text-slate-500">No spending has been recorded yet.</p>
                ) : (
                    <div className="rounded-xl border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-slate-50/60">
                                <tr>
                                    <th className={th}>Date</th>
                                    <th className={th}>Expense head</th>
                                    <th className={th}>Details</th>
                                    <th className={cn(th, 'text-right')}>Amount</th>
                                    {canRecord && <th className={th}><span className="sr-only">Remove</span></th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {imprest.expenses.map(e => (
                                    <tr key={e.id}>
                                        <td className={cn(td, 'whitespace-nowrap text-slate-500')}>{formatDate(`${e.date}T12:00:00`)}</td>
                                        <td className={cn(td, 'whitespace-nowrap')}>{e.category}</td>
                                        <td className={cn(td, 'font-medium min-w-[12rem]')}>
                                            {e.description}
                                            {e.receiptRef && <span className="block text-[10px] font-mono text-slate-400">Receipt: {e.receiptRef}</span>}
                                        </td>
                                        <td className={cn(td, 'text-right whitespace-nowrap text-rose-700')}>{formatNGN(e.amount)}</td>
                                        {canRecord && (
                                            <td className="px-2 py-2.5 text-right">
                                                <button type="button" onClick={() => setToDelete(e.id)} aria-label="Remove entry" className="p-1.5 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors">
                                                    <Trash2 size={14} />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {canRecord && released && (
                <form onSubmit={submit} className="mx-5 mb-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-3">Record an expense</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                        <label className="space-y-1 lg:col-span-1">
                            <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Date spent</span>
                            <input type="date" required value={date} max={todayLagos()} onChange={e => setDate(e.target.value)} className={input} />
                        </label>
                        <label className="space-y-1 lg:col-span-2">
                            <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Expense head</span>
                            <select required value={category} onChange={e => setCategory(e.target.value)} className={input}>
                                <option value="">Choose…</option>
                                {IMPREST_EXPENSE_SECTIONS.map(sec => (
                                    <optgroup key={sec.key} label={`${sec.key}. ${sec.title}`}>
                                        {sec.heads.map(h => <option key={h} value={h}>{h}</option>)}
                                    </optgroup>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-1 lg:col-span-1">
                            <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Amount (₦)</span>
                            <input inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 4500" className={cn(input, over && 'border-rose-400')} />
                        </label>
                        <label className="space-y-1 lg:col-span-2">
                            <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Receipt no. (optional)</span>
                            <input value={receiptRef} maxLength={100} onChange={e => setReceiptRef(e.target.value)} className={input} />
                        </label>
                        <label className="space-y-1 sm:col-span-2 lg:col-span-5">
                            <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">What was bought or paid for</span>
                            <input required value={description} maxLength={500} onChange={e => setDescription(e.target.value)} placeholder="e.g. 4 bags of detergent for Block B" className={input} />
                        </label>
                        <div className="flex items-end lg:col-span-1">
                            <button type="submit" disabled={saving || over} className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors disabled:opacity-50">
                                <Plus size={13} /> {saving ? 'Saving…' : 'Add'}
                            </button>
                        </div>
                    </div>
                    <p className={cn('text-[10px] font-medium mt-2', over ? 'text-rose-600' : 'text-slate-400')}>
                        {over ? `More than the ${formatNGN(imprest.balance)} you have in hand.` : `Balance in hand: ${formatNGN(imprest.balance)}.`}
                    </p>
                </form>
            )}

            <ConfirmationModal
                isOpen={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Remove this entry?"
                description="The amount goes back into the balance in hand. The removal is kept in the audit trail."
                confirmText="Remove"
                isLoading={deleting}
            />
        </section>
    );
}
