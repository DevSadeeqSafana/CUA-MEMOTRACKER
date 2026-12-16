'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Download, Printer } from 'lucide-react';
import { Parser } from 'json2csv';
import toast from 'react-hot-toast';
import { cn, formatDate } from '@/lib/utils';
import ReportModal from '@/components/reports/ReportModal';
import { MobileCard, MobileCardList } from '@/components/ui/MobileCard';
import type { VendorReport, VendorReportMemo, VendorReportRow } from '@/lib/vendor-report';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const th = 'px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap';
const td = 'px-4 py-3 text-xs font-bold text-slate-700 whitespace-nowrap';
// The Staff Portal's vendor_id, so both systems refer to a vendor the same way
const vendorCode = (id: number | null) => (id ? String(id) : '—');

const statusBadge = (status: string) => cn(
    'text-[9px] font-black px-2.5 py-1 rounded-full border uppercase tracking-widest whitespace-nowrap',
    status === 'Processed' ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
        : status === 'In Progress' ? 'bg-blue-50 border-blue-200 text-blue-700'
        : status === 'Partially Paid' ? 'bg-violet-50 border-violet-200 text-violet-700'
        : 'bg-amber-50 border-amber-200 text-amber-700'
);

function downloadCsv(filename: string, csv: string) {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/** The memos behind one vendor's totals. */
export function VendorMemoBreakdown({ row }: { row: VendorReportRow }) {
    const showPayee = row.vendorId === null;
    return (
        <>
        <div className="hidden lg:block print:block overflow-x-auto">
            <table className="w-full text-left">
                <thead className="bg-slate-50/60">
                    <tr>
                        <th className={th}>Memo</th>
                        {showPayee && <th className={th}>Payee</th>}
                        <th className={th}>Status</th>
                        <th className={th}>Sent to Finance</th>
                        <th className={cn(th, 'text-right')}>Invoice amount</th>
                        <th className={cn(th, 'text-right')}>Amount paid</th>
                        <th className={cn(th, 'text-right')}>Balance</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {row.memos.map(m => (
                        <tr key={m.processingId}>
                            <td className={cn(td, 'whitespace-normal min-w-[14rem]')}>
                                <Link href={`/dashboard/memos/${m.uuid}`} className="text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline">{m.title}</Link>
                                <p className="text-[10px] font-mono text-slate-400 mt-0.5">{m.reference || '—'}</p>
                            </td>
                            {showPayee && <td className={cn(td, 'whitespace-normal min-w-[8rem]')}>{m.payee || <span className="text-slate-300">Not set</span>}</td>}
                            <td className={td}><span className={statusBadge(m.status)}>{m.status}</span></td>
                            <td className={cn(td, 'text-slate-500')}>{formatDate(m.routedAt)}</td>
                            <td className={cn(td, 'text-right')}>{formatNGN(m.invoice)}</td>
                            <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(m.paid)}</td>
                            <td className={cn(td, 'text-right', m.balance > 0 ? 'text-violet-700' : 'text-slate-300')}>{formatNGN(m.balance)}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200">
                    <tr>
                        <td className={cn(td, 'font-black text-[#0b2a5b]')} colSpan={showPayee ? 4 : 3}>Total ({row.memos.length} memo{row.memos.length === 1 ? '' : 's'})</td>
                        <td className={cn(td, 'text-right font-black')}>{formatNGN(row.invoice)}</td>
                        <td className={cn(td, 'text-right font-black text-emerald-700')}>{formatNGN(row.paid)}</td>
                        <td className={cn(td, 'text-right font-black text-violet-700')}>{formatNGN(row.balance)}</td>
                    </tr>
                </tfoot>
            </table>
        </div>
        <MobileCardList>
            {row.memos.map(m => (
                <MobileCard
                    key={m.processingId}
                    href={`/dashboard/memos/${m.uuid}`}
                    eyebrow={m.reference || undefined}
                    title={m.title}
                    subtitle={<>Sent to Finance {formatDate(m.routedAt)}{showPayee ? ` · ${m.payee || 'Payee not set'}` : ''}</>}
                    badge={<span className={statusBadge(m.status)}>{m.status}</span>}
                    fields={[
                        { label: 'Invoice', value: formatNGN(m.invoice) },
                        { label: 'Paid', value: formatNGN(m.paid), tone: 'paid', numeric: true },
                        { label: 'Balance', value: formatNGN(m.balance), tone: m.balance > 0 ? 'balance' : 'muted' },
                    ]}
                />
            ))}
            <MobileCard
                highlight
                title={`Total (${row.memos.length} memo${row.memos.length === 1 ? '' : 's'})`}
                fields={[
                    { label: 'Invoice', value: formatNGN(row.invoice), tone: 'strong' },
                    { label: 'Paid', value: formatNGN(row.paid), tone: 'paid', numeric: true },
                    { label: 'Balance', value: formatNGN(row.balance), tone: 'balance' },
                ]}
            />
        </MobileCardList>
        </>
    );
}

export default function VendorReportTable({ report, singleVendor }: { report: VendorReport; singleVendor: boolean }) {
    const [open, setOpen] = useState<VendorReportRow | null>(null);
    const close = useCallback(() => setOpen(null), []);
    const { rows, totals } = report;

    const exportCsv = () => {
        try {
            const date = new Date().toISOString().slice(0, 10);
            if (singleVendor && rows.length === 1) {
                const row = rows[0];
                const parser = new Parser<VendorReportMemo>({
                    fields: [
                        { label: 'Vendor ID', value: () => vendorCode(row.vendorId) },
                        { label: 'Vendor name', value: () => row.name },
                        { label: 'Reference', value: 'reference' },
                        { label: 'Memo title', value: 'title' },
                        { label: 'Status', value: 'status' },
                        { label: 'Sent to Finance', value: (m: VendorReportMemo) => m.routedAt.slice(0, 10) },
                        { label: 'Invoice amount (NGN)', value: (m: VendorReportMemo) => m.invoice.toFixed(2) },
                        { label: 'Amount paid (NGN)', value: (m: VendorReportMemo) => m.paid.toFixed(2) },
                        { label: 'Balance (NGN)', value: (m: VendorReportMemo) => m.balance.toFixed(2) },
                    ],
                });
                downloadCsv(`Vendor_Report_${row.vendorId ?? 'unlisted'}_${date}.csv`, parser.parse(row.memos));
            } else {
                const parser = new Parser<VendorReportRow>({
                    fields: [
                        { label: 'Vendor ID', value: (r: VendorReportRow) => vendorCode(r.vendorId) },
                        { label: 'Vendor name', value: 'name' },
                        { label: 'Memos', value: (r: VendorReportRow) => r.memos.length },
                        { label: 'Invoice amount (NGN)', value: (r: VendorReportRow) => r.invoice.toFixed(2) },
                        { label: 'Amount paid (NGN)', value: (r: VendorReportRow) => r.paid.toFixed(2) },
                        { label: 'Balance (NGN)', value: (r: VendorReportRow) => r.balance.toFixed(2) },
                    ],
                });
                downloadCsv(`Vendor_Report_${date}.csv`, parser.parse(rows));
            }
            toast.success('Vendor report exported');
        } catch (e) {
            console.error(e);
            toast.error('Failed to export the report.');
        }
    };

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-black text-[#0b2a5b]">{singleVendor && rows[0] ? rows[0].name : 'All vendors'}</h2>
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                        {singleVendor ? 'Every memo in the finance queue for this vendor.' : 'One row per vendor. Click a vendor name to see the memos that make up its total.'}
                    </p>
                </div>
                <div className="flex gap-2 print:hidden">
                    <button type="button" onClick={() => window.print()} disabled={rows.length === 0} className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors disabled:opacity-40">
                        <Printer size={13} /> Print
                    </button>
                    <button type="button" onClick={exportCsv} disabled={rows.length === 0} className="flex items-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors shadow-md disabled:opacity-40">
                        <Download size={13} /> Export CSV
                    </button>
                </div>
            </div>

            {rows.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-slate-400 font-medium">No memos in the finance queue match these filters.</p>
            ) : (
                <>
                <div className="hidden lg:block print:block overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50/60">
                            <tr>
                                <th className={th}>Vendor ID</th>
                                <th className={th}>Vendor name</th>
                                <th className={cn(th, 'text-right')}>Invoice amount</th>
                                <th className={cn(th, 'text-right')}>Amount paid</th>
                                <th className={cn(th, 'text-right')}>Balance</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map(r => (
                                <tr key={r.vendorId ?? 'none'} className="hover:bg-slate-50/60">
                                    <td className={cn(td, 'font-mono text-slate-500')}>{vendorCode(r.vendorId)}</td>
                                    <td className={cn(td, 'whitespace-normal min-w-[12rem]')}>
                                        <button
                                            type="button"
                                            onClick={() => setOpen(r)}
                                            className={cn('text-left font-black hover:underline', r.vendorId ? 'text-[#0b2a5b] hover:text-[#1a5aa6]' : 'italic text-slate-500 hover:text-slate-700')}
                                        >
                                            {r.name}
                                        </button>
                                        <span className="ml-2 text-[10px] font-semibold text-slate-400">{r.memos.length} memo{r.memos.length === 1 ? '' : 's'}</span>
                                    </td>
                                    <td className={cn(td, 'text-right')}>{formatNGN(r.invoice)}</td>
                                    <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(r.paid)}</td>
                                    <td className={cn(td, 'text-right font-black', r.balance > 0 ? 'text-violet-700' : 'text-slate-300')}>{formatNGN(r.balance)}</td>
                                </tr>
                            ))}
                        </tbody>
                        {rows.length > 1 && (
                            <tfoot className="bg-slate-50 border-t-2 border-slate-200">
                                <tr>
                                    <td className={cn(td, 'font-black text-[#0b2a5b]')} colSpan={2}>Total ({rows.length} vendors, {totals.memos} memos)</td>
                                    <td className={cn(td, 'text-right font-black')}>{formatNGN(totals.invoice)}</td>
                                    <td className={cn(td, 'text-right font-black text-emerald-700')}>{formatNGN(totals.paid)}</td>
                                    <td className={cn(td, 'text-right font-black text-violet-700')}>{formatNGN(totals.balance)}</td>
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>
                <MobileCardList>
                    {rows.map(r => (
                        <MobileCard
                            key={r.vendorId ?? 'none'}
                            eyebrow={r.vendorId ? `Vendor ID ${r.vendorId}` : 'Not a registered vendor'}
                            title={
                                <button type="button" onClick={() => setOpen(r)} className={cn('text-left underline decoration-slate-300 underline-offset-2', !r.vendorId && 'italic text-slate-500')}>
                                    {r.name}
                                </button>
                            }
                            subtitle={`${r.memos.length} memo${r.memos.length === 1 ? '' : 's'}`}
                            fields={[
                                { label: 'Invoice', value: formatNGN(r.invoice) },
                                { label: 'Paid', value: formatNGN(r.paid), tone: 'paid', numeric: true },
                                { label: 'Balance', value: formatNGN(r.balance), tone: r.balance > 0 ? 'balance' : 'muted' },
                            ]}
                        />
                    ))}
                    {rows.length > 1 && (
                        <MobileCard
                            highlight
                            title={`Total (${rows.length} vendors, ${totals.memos} memos)`}
                            fields={[
                                { label: 'Invoice', value: formatNGN(totals.invoice), tone: 'strong' },
                                { label: 'Paid', value: formatNGN(totals.paid), tone: 'paid', numeric: true },
                                { label: 'Balance', value: formatNGN(totals.balance), tone: 'balance' },
                            ]}
                        />
                    )}
                </MobileCardList>
                </>
            )}

            {/* A single-vendor report shows its memos on the page too, so it prints in full */}
            {singleVendor && rows.length === 1 && (
                <div className="border-t border-slate-100">
                    <p className="px-5 pt-4 pb-2 text-[10px] font-black uppercase tracking-widest text-slate-400">Memos behind this total</p>
                    <VendorMemoBreakdown row={rows[0]} />
                </div>
            )}

            {open && (
                <ReportModal
                    title={open.name}
                    subtitle={`${open.vendorId ? `Vendor ID ${open.vendorId} · ` : ''}${open.memos.length} memo${open.memos.length === 1 ? '' : 's'} · Balance ${formatNGN(open.balance)}`}
                    onClose={close}
                    actions={open.vendorId ? (
                        <Link href={`/dashboard/vendor-report?vendor=${open.vendorId}`} onClick={close} className="hidden sm:inline-flex px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600">
                            Report for this vendor
                        </Link>
                    ) : undefined}
                >
                    <VendorMemoBreakdown row={open} />
                </ReportModal>
            )}
        </section>
    );
}
