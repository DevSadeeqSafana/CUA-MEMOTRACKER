export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { auth } from '@/auth';
import { AlertCircle, Building2, Filter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { canViewFinanceReports } from '@/lib/finance-report';
import { getVendorReport, listVendorsInFinanceQueue } from '@/lib/vendor-report';
import VendorReportTable from '@/components/reports/VendorReportTable';

export const metadata = {
    title: 'Vendor Report | CUA Memo System',
    description: 'Invoice amount, amount paid and balance owed to each vendor',
};

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const field = 'w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none';
const label = 'block text-[9px] font-black uppercase tracking-widest text-slate-400';

export default async function VendorReportPage({
    searchParams,
}: {
    searchParams: Promise<{ vendor?: string; from?: string; to?: string }>;
}) {
    const session = await auth();
    if (!session?.user) return null;

    if (!canViewFinanceReports(session)) {
        return (
            <div className="flex flex-col items-center justify-center py-20 bg-white border border-slate-200 rounded-2xl shadow-sm text-center px-6">
                <AlertCircle size={40} className="text-rose-500 mb-4" />
                <h2 className="text-xl font-bold text-[#0b2a5b]">Access Restricted</h2>
                <p className="text-sm text-slate-500 mt-2 max-w-md">The vendor report is available to the Accountant, the Vice-Chancellor and administrators.</p>
            </div>
        );
    }

    const sp = await searchParams;
    const vendorId = Number(sp.vendor);
    const filters = {
        vendorId: Number.isInteger(vendorId) && vendorId > 0 ? vendorId : undefined,
        from: sp.from && DATE_RE.test(sp.from) ? sp.from : '',
        to: sp.to && DATE_RE.test(sp.to) ? sp.to : '',
    };
    const [report, vendors] = await Promise.all([getVendorReport(filters), listVendorsInFinanceQueue()]);
    const single = Boolean(filters.vendorId);
    const isFiltered = single || Boolean(filters.from || filters.to);
    const vendorName = single ? vendors.find(v => v.id === filters.vendorId)?.name : undefined;

    const tiles = [
        { label: 'Invoice amount', value: formatNGN(report.totals.invoice), tone: 'text-[#0b2a5b]' },
        { label: 'Amount paid', value: formatNGN(report.totals.paid), tone: 'text-emerald-700' },
        { label: 'Balance owed', value: formatNGN(report.totals.balance), tone: 'text-violet-700' },
        { label: single ? 'Memos' : 'Vendors', value: String(single ? report.totals.memos : report.rows.filter(r => r.vendorId).length), tone: 'text-[#0b2a5b]' },
    ];

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                        <Building2 size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-3xl font-medium tracking-tight text-[#0b2a5b] font-display break-words">
                            {single ? `Vendor Report: ${vendorName || `Vendor ${filters.vendorId}`}` : 'Consolidated Vendor Report'}
                        </h1>
                        <p className="text-xs text-slate-500 font-medium">
                            What each vendor has been invoiced on memos in the finance queue, what has been paid, and the balance still owed.
                            {(filters.from || filters.to) && ` Memos sent to Finance ${filters.from ? `from ${filters.from}` : ''}${filters.from && filters.to ? ' ' : ''}${filters.to ? `to ${filters.to}` : ''}.`}
                        </p>
                    </div>
                </div>
            </div>

            <form method="GET" className="print:hidden bg-white border border-slate-200 rounded-xl shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <label className="space-y-1 min-w-0">
                    <span className={label}>Vendor</span>
                    <select name="vendor" defaultValue={filters.vendorId ? String(filters.vendorId) : ''} className={field}>
                        <option value="">All vendors</option>
                        {vendors.map(v => <option key={v.id} value={v.id}>{v.name} ({v.id})</option>)}
                    </select>
                </label>
                <label className="space-y-1 min-w-0">
                    <span className={label}>Sent to Finance from</span>
                    <input type="date" name="from" defaultValue={filters.from} className={field} />
                </label>
                <label className="space-y-1 min-w-0">
                    <span className={label}>To</span>
                    <input type="date" name="to" defaultValue={filters.to} className={field} />
                </label>
                <div className="flex gap-2">
                    <button type="submit" className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors">
                        <Filter size={12} /> Show report
                    </button>
                    {isFiltered && (
                        <Link href="/dashboard/vendor-report" className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors text-center">
                            Clear
                        </Link>
                    )}
                </div>
            </form>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {tiles.map(t => (
                    <div key={t.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm min-w-0">
                        <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">{t.label}</p>
                        <p className={cn('mt-1 text-lg md:text-xl font-black tracking-tight truncate', t.tone)}>{t.value}</p>
                    </div>
                ))}
            </div>

            <VendorReportTable report={report} singleVendor={single} />

            <p className="text-[11px] text-slate-400 font-medium">
                Invoice amount is the total the Accountant set on each memo, or the memo&apos;s budget items if none was set.
                Rejected memos are not included, and a memo marked Processed counts as fully settled.
            </p>
        </div>
    );
}
