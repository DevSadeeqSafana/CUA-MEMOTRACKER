'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Download, Printer } from 'lucide-react';
import { Parser } from 'json2csv';
import toast from 'react-hot-toast';
import { cn, formatDate } from '@/lib/utils';
import ReportModal from '@/components/reports/ReportModal';
import { MobileCard, MobileCardList } from '@/components/ui/MobileCard';
import type { ImprestHolderRow, ImprestRecord, ImprestReport } from '@/lib/imprest';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const th = 'px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap';
const td = 'px-4 py-3 text-xs font-bold text-slate-700 whitespace-nowrap';
const day = (ymd: string) => formatDate(`${ymd}T12:00:00`);

/** One imprest: the amount given and its date, then each item spent with its date. */
export function ImprestBreakdown({ imprest }: { imprest: ImprestRecord }) {
    return (
        <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                    <Link href={`/dashboard/imprest/${imprest.id}`} className="text-xs font-black text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline break-words">{imprest.title}</Link>
                    <p className="text-[10px] font-mono text-slate-400">{imprest.reference || '—'}</p>
                </div>
                <p className="text-[11px] font-bold text-emerald-700">Balance in hand {formatNGN(imprest.balance)}</p>
            </div>
            <div className="hidden lg:block print:block overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr>
                            <th className={th}>Date</th>
                            <th className={th}>Item</th>
                            <th className={cn(th, 'text-right')}>Given</th>
                            <th className={cn(th, 'text-right')}>Spent</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {imprest.releases.length === 0 && (
                            <tr><td colSpan={4} className={cn(td, 'text-slate-400 font-medium italic')}>No money released yet</td></tr>
                        )}
                        {imprest.releases.map(r => (
                            <tr key={`r${r.id}`} className="bg-emerald-50/40">
                                <td className={cn(td, 'text-slate-500')}>{formatDate(r.date)}</td>
                                <td className={cn(td, 'whitespace-normal')}>Amount given <span className="font-mono text-[10px] text-slate-400">({r.voucher})</span></td>
                                <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(r.amount)}</td>
                                <td className={td} />
                            </tr>
                        ))}
                        {imprest.expenses.map(e => (
                            <tr key={`e${e.id}`}>
                                <td className={cn(td, 'text-slate-500')}>{day(e.date)}</td>
                                <td className={cn(td, 'whitespace-normal min-w-[14rem]')}>
                                    <span className="text-slate-400 font-semibold">{e.category}:</span> {e.description}
                                    {e.receiptRef && <span className="ml-1 font-mono text-[10px] text-slate-400">(Receipt {e.receiptRef})</span>}
                                    {e.status !== 'Approved' && (
                                        <span className={cn('ml-2 text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded border', e.status === 'Pending' ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-rose-50 border-rose-200 text-rose-700')}>
                                            {e.status === 'Pending' ? 'Awaiting review' : 'Rejected'}
                                        </span>
                                    )}
                                </td>
                                <td className={td} />
                                <td className={cn(td, 'text-right', e.status === 'Approved' ? 'text-rose-700' : e.status === 'Pending' ? 'text-amber-600' : 'text-slate-300 line-through')}>{formatNGN(e.amount)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50">
                        <tr>
                            <td className={cn(td, 'font-black text-[#0b2a5b]')} colSpan={2}>Total</td>
                            <td className={cn(td, 'text-right font-black text-emerald-700')}>{formatNGN(imprest.given)}</td>
                            <td className={cn(td, 'text-right font-black text-rose-700')}>
                                {formatNGN(imprest.spent)}
                                {imprest.pending > 0 && <span className="block text-[10px] font-bold text-amber-600">+ {formatNGN(imprest.pending)} awaiting review</span>}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <MobileCardList>
                {imprest.releases.length === 0 && (
                    <li className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-3 text-xs font-medium italic text-slate-400">No money released yet</li>
                )}
                {imprest.releases.map(r => (
                    <MobileCard
                        key={`r${r.id}`}
                        className="bg-emerald-50/40 py-3"
                        title="Amount given"
                        subtitle={<>{formatDate(r.date)} · <span className="font-mono">{r.voucher}</span></>}
                        badge={<span className="text-xs font-black text-emerald-700">{formatNGN(r.amount)}</span>}
                    />
                ))}
                {imprest.expenses.map(e => (
                    <MobileCard
                        key={`e${e.id}`}
                        className="py-3"
                        eyebrow={e.category}
                        title={e.description}
                        subtitle={<>{day(e.date)}{e.receiptRef ? ` · Receipt ${e.receiptRef}` : ''}</>}
                        badge={<>
                            <span className={cn('text-xs font-black', e.status === 'Approved' ? 'text-rose-700' : e.status === 'Pending' ? 'text-amber-600' : 'text-slate-300 line-through')}>{formatNGN(e.amount)}</span>
                            {e.status !== 'Approved' && (
                                <span className={cn('text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded border', e.status === 'Pending' ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-rose-50 border-rose-200 text-rose-700')}>
                                    {e.status === 'Pending' ? 'Awaiting review' : 'Rejected'}
                                </span>
                            )}
                        </>}
                    />
                ))}
                <MobileCard
                    highlight
                    title="Total"
                    fields={[
                        { label: 'Given', value: formatNGN(imprest.given), tone: 'paid' },
                        { label: 'Spent', value: formatNGN(imprest.spent), tone: 'danger', numeric: true },
                        ...(imprest.pending > 0 ? [{ label: 'Awaiting review', value: formatNGN(imprest.pending), wide: true }] : []),
                    ]}
                />
            </MobileCardList>
        </div>
    );
}

export default function ImprestReportTable({ report }: { report: ImprestReport }) {
    const [open, setOpen] = useState<ImprestHolderRow | null>(null);
    const close = useCallback(() => setOpen(null), []);
    const { holders, totals } = report;

    const exportCsv = () => {
        try {
            const parser = new Parser({
                fields: [
                    { label: 'Imprest Manager', value: 'holderName' },
                    { label: 'Department', value: 'department' },
                    { label: 'Imprests', value: (r: ImprestHolderRow) => r.imprests.length },
                    { label: 'Amount given (NGN)', value: (r: ImprestHolderRow) => r.given.toFixed(2) },
                    { label: 'Amount spent, approved (NGN)', value: (r: ImprestHolderRow) => r.spent.toFixed(2) },
                    { label: 'Awaiting review (NGN)', value: (r: ImprestHolderRow) => r.pending.toFixed(2) },
                    { label: 'Balance (NGN)', value: (r: ImprestHolderRow) => r.balance.toFixed(2) },
                ],
            });
            const total = { holderName: 'TOTAL', department: '', imprests: { length: totals.imprests }, given: totals.given, spent: totals.spent, pending: totals.pending, balance: totals.balance };
            const csv = parser.parse([...holders, total as unknown as ImprestHolderRow]);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Imprest_Report_${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            toast.success('Imprest report exported');
        } catch (e) {
            console.error(e);
            toast.error('Failed to export the report.');
        }
    };

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-black text-[#0b2a5b]">Imprest by Imprest Manager</h2>
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">One row per Imprest Manager. Click a name to see what they were given and each item spent.</p>
                </div>
                <div className="flex gap-2 print:hidden">
                    <button type="button" onClick={() => window.print()} disabled={holders.length === 0} className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors disabled:opacity-40">
                        <Printer size={13} /> Print
                    </button>
                    <button type="button" onClick={exportCsv} disabled={holders.length === 0} className="flex items-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors shadow-md disabled:opacity-40">
                        <Download size={13} /> Export CSV
                    </button>
                </div>
            </div>

            {holders.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-slate-400 font-medium">
                    No memo has been marked as imprest yet. The Accountant can mark one in the Finance Queue.
                </p>
            ) : (
                <>
                <div className="hidden lg:block print:block overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50/60">
                            <tr>
                                <th className={th}>Imprest Manager</th>
                                <th className={th}>Department</th>
                                <th className={cn(th, 'text-right')}>Amount given</th>
                                <th className={cn(th, 'text-right')}>Spent (approved)</th>
                                <th className={cn(th, 'text-right')}>Awaiting review</th>
                                <th className={cn(th, 'text-right')}>Balance</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {holders.map(h => (
                                <tr key={h.holderId} className="hover:bg-slate-50/60">
                                    <td className={cn(td, 'whitespace-normal min-w-[12rem]')}>
                                        <button type="button" onClick={() => setOpen(h)} className="text-left font-black text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline">{h.holderName}</button>
                                        <span className="ml-2 text-[10px] font-semibold text-slate-400">{h.imprests.length} imprest{h.imprests.length === 1 ? '' : 's'}</span>
                                    </td>
                                    <td className={cn(td, 'whitespace-normal text-slate-500')}>{h.department || '—'}</td>
                                    <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(h.given)}</td>
                                    <td className={cn(td, 'text-right text-rose-700')}>{formatNGN(h.spent)}</td>
                                    <td className={cn(td, 'text-right', h.pending > 0 ? 'text-amber-600' : 'text-slate-300')}>{formatNGN(h.pending)}</td>
                                    <td className={cn(td, 'text-right font-black', h.balance > 0 ? 'text-[#0b2a5b]' : 'text-slate-300')}>{formatNGN(h.balance)}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200">
                            <tr>
                                <td className={cn(td, 'font-black text-[#0b2a5b]')} colSpan={2}>Total ({holders.length} holder{holders.length === 1 ? '' : 's'}, {totals.imprests} imprest{totals.imprests === 1 ? '' : 's'})</td>
                                <td className={cn(td, 'text-right font-black text-emerald-700')}>{formatNGN(totals.given)}</td>
                                <td className={cn(td, 'text-right font-black text-rose-700')}>{formatNGN(totals.spent)}</td>
                                <td className={cn(td, 'text-right font-black text-amber-600')}>{formatNGN(totals.pending)}</td>
                                <td className={cn(td, 'text-right font-black text-[#0b2a5b]')}>{formatNGN(totals.balance)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
                <MobileCardList>
                    {holders.map(h => (
                        <MobileCard
                            key={h.holderId}
                            title={
                                <button type="button" onClick={() => setOpen(h)} className="text-left underline decoration-slate-300 underline-offset-2">
                                    {h.holderName}
                                </button>
                            }
                            subtitle={<>{h.department || 'No department'} · {h.imprests.length} imprest{h.imprests.length === 1 ? '' : 's'}</>}
                            fields={[
                                { label: 'Given', value: formatNGN(h.given), tone: 'paid' },
                                { label: 'Spent (approved)', value: formatNGN(h.spent), tone: 'danger', numeric: true },
                                { label: 'Awaiting review', value: formatNGN(h.pending), tone: h.pending > 0 ? 'default' : 'muted' },
                                { label: 'Balance', value: formatNGN(h.balance), tone: h.balance > 0 ? 'strong' : 'muted', numeric: true },
                            ]}
                            footer={
                                <button type="button" onClick={() => setOpen(h)} className="text-[11px] font-bold text-[#1a5aa6]">
                                    See what was given and spent →
                                </button>
                            }
                        />
                    ))}
                    <MobileCard
                        highlight
                        title={`Total (${holders.length} holder${holders.length === 1 ? '' : 's'}, ${totals.imprests} imprest${totals.imprests === 1 ? '' : 's'})`}
                        fields={[
                            { label: 'Given', value: formatNGN(totals.given), tone: 'paid' },
                            { label: 'Spent', value: formatNGN(totals.spent), tone: 'danger', numeric: true },
                            { label: 'Awaiting review', value: formatNGN(totals.pending) },
                            { label: 'Balance', value: formatNGN(totals.balance), tone: 'strong', numeric: true },
                        ]}
                    />
                </MobileCardList>
                </>
            )}

            {open && (
                <ReportModal
                    title={open.holderName}
                    subtitle={`Given ${formatNGN(open.given)} · Spent ${formatNGN(open.spent)}${open.pending > 0 ? ` · Awaiting review ${formatNGN(open.pending)}` : ''} · Balance in hand ${formatNGN(open.balance)}`}
                    onClose={close}
                >
                    <div className="p-5 space-y-4">
                        {open.imprests.map(i => <ImprestBreakdown key={i.id} imprest={i} />)}
                    </div>
                </ReportModal>
            )}
        </section>
    );
}
