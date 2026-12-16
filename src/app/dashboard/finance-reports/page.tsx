export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { auth } from '@/auth';
import { AlertCircle, Landmark, Wallet, CheckCircle2, Clock, Receipt, Hourglass, Filter, FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { MobileCard, MobileCardList } from '@/components/ui/MobileCard';
import { canViewFinanceReports, FINANCE_STATUSES, type FinanceBreakdownRow } from '@/lib/finance-report';
import { getExpenseReport, getActiveSemester, expenseReportQuery, todayLagos, lagosDay } from '@/lib/expense-report';

export const metadata = {
    title: 'Finance Reports | CUA Memo System',
    description: 'Payments made, amounts expected and outstanding obligations on finance memos',
};

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const statusBadge = (status: string) => cn(
    'text-[9px] font-black px-2.5 py-1 rounded-full border uppercase tracking-widest whitespace-nowrap',
    status === 'Processed' ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
        : status === 'Rejected' ? 'bg-rose-50 border-rose-200 text-rose-700'
        : status === 'In Progress' ? 'bg-blue-50 border-blue-200 text-blue-700'
        : status === 'Partially Paid' ? 'bg-violet-50 border-violet-200 text-violet-700'
        : 'bg-amber-50 border-amber-200 text-amber-700'
);

const th = 'px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap';
const td = 'px-4 py-3 text-xs font-bold text-slate-700 whitespace-nowrap';

function SectionCard({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden min-w-0">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-black text-[#0b2a5b]">{title}</h2>
                    {subtitle && <p className="text-[11px] text-slate-400 font-medium mt-0.5">{subtitle}</p>}
                </div>
                {action}
            </div>
            {children}
        </section>
    );
}

function BreakdownTable({ rows, labelHeading, empty }: { rows: FinanceBreakdownRow[]; labelHeading: string; empty: string }) {
    if (rows.length === 0) return <p className="px-5 py-8 text-center text-xs text-slate-400 font-medium">{empty}</p>;
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left">
                <thead className="bg-slate-50/60">
                    <tr>
                        <th className={th}>{labelHeading}</th>
                        <th className={cn(th, 'text-center')}>Memos</th>
                        <th className={cn(th, 'text-right')}>Expected</th>
                        <th className={cn(th, 'text-right')}>Paid</th>
                        <th className={cn(th, 'text-right')}>Outstanding</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {rows.map(r => (
                        <tr key={r.label}>
                            <td className={cn(td, 'whitespace-normal min-w-[9rem]')}>{r.label}</td>
                            <td className={cn(td, 'text-center')}>{r.memos}</td>
                            <td className={cn(td, 'text-right')}>{formatNGN(r.expected)}</td>
                            <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(r.paid)}</td>
                            <td className={cn(td, 'text-right text-violet-700')}>{formatNGN(r.outstanding)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default async function FinanceReportsPage({
    searchParams,
}: {
    searchParams: Promise<{ from?: string; to?: string; status?: string; category?: string; department?: string; staff?: string }>;
}) {
    const session = await auth();
    if (!session?.user) return null;

    if (!canViewFinanceReports(session)) {
        return (
            <div className="flex flex-col items-center justify-center py-20 bg-card border rounded-2xl shadow-sm text-center px-6">
                <AlertCircle size={48} className="text-destructive mb-4" />
                <h2 className="text-xl font-bold">Access Restricted</h2>
                <p className="text-muted-foreground mt-2 max-w-md">
                    Finance reports are available to the Accountant, the Vice-Chancellor and administrators.
                    Please contact your IT department if you believe this is an error.
                </p>
            </div>
        );
    }

    const [expense, activeSemester] = await Promise.all([getExpenseReport(await searchParams), getActiveSemester()]);
    const report = expense.finance;
    const { kpis, filters } = report;
    const isFiltered = Boolean(filters.from || filters.to || filters.status || filters.category || filters.department || filters.createdBy);
    const exportQuery = expenseReportQuery(filters);
    const exportHref = (format: string) => `/api/finance-reports/export?format=${format}${exportQuery ? `&${exportQuery}` : ''}`;

    // Date shortcuts: they keep the other filters
    const today = todayLagos();
    const [ty, tm] = today.split('-').map(Number);
    const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const lastMonthEnd = new Date(Date.UTC(ty, tm - 1, 0));
    const presets = [
        { label: 'This month', from: ymd(ty, tm, 1), to: today },
        { label: 'Last month', from: ymd(lastMonthEnd.getUTCFullYear(), lastMonthEnd.getUTCMonth() + 1, 1), to: ymd(lastMonthEnd.getUTCFullYear(), lastMonthEnd.getUTCMonth() + 1, lastMonthEnd.getUTCDate()) },
        ...(activeSemester ? [{ label: `This semester (${activeSemester.label})`, from: activeSemester.from, to: activeSemester.to < today ? activeSemester.to : today }] : []),
        { label: 'This year', from: ymd(ty, 1, 1), to: today },
    ];
    const presetHref = (from: string, to: string) => {
        const q = new URLSearchParams(exportQuery);
        q.set('from', from);
        q.set('to', to);
        return `/dashboard/finance-reports?${q.toString()}`;
    };
    const maxMonth = Math.max(0, ...report.paymentsByMonth.map(m => m.amount));

    const kpiCards = [
        { label: 'Total Expected', value: formatNGN(kpis.totalExpected), note: `Across ${kpis.memosInQueue - kpis.rejected} active memo(s)`, icon: Landmark, tone: 'navy' },
        { label: 'Total Paid', value: formatNGN(kpis.totalPaid), note: `${kpis.paymentCount} payment(s) recorded`, icon: CheckCircle2, tone: 'emerald' },
        { label: 'Outstanding Balance', value: formatNGN(kpis.outstanding), note: 'Still owed on open memos', icon: Wallet, tone: 'violet' },
        { label: 'Settled', value: `${kpis.completionPercent}%`, note: 'Of expected: paid, or marked Processed', icon: Clock, tone: 'gold' },
    ] as const;

    const statCards = [
        { label: 'Memos in queue', value: kpis.memosInQueue },
        { label: 'Fully paid', value: kpis.fullyPaid },
        { label: 'Partially paid', value: kpis.partiallyPaid },
        { label: 'In progress', value: kpis.inProgress },
        { label: 'Pending', value: kpis.pending },
        { label: 'Rejected', value: kpis.rejected },
        { label: 'Payments made', value: kpis.paymentCount },
        { label: 'Paid vs expected', value: `${kpis.paidPercent}%` },
        { label: 'Average payment', value: formatNGN(kpis.averagePayment) },
        { label: 'Oldest unpaid', value: kpis.oldestUnpaidDays === null ? '—' : `${kpis.oldestUnpaidDays} day(s)` },
        { label: 'Rejected amount', value: formatNGN(kpis.rejectedAmount) },
        { label: 'Memos with no amount', value: kpis.memosWithoutAmount },
    ];

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            {/* Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                        <Receipt size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-3xl font-medium tracking-tight text-[#0b2a5b] font-display">Payments &amp; Financial Report</h1>
                        <p className="text-xs text-slate-500 font-medium">Payments made, amounts expected and outstanding obligations on finance memos.</p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {[
                        { format: 'pdf', label: 'PDF', icon: FileDown, primary: true },
                        { format: 'xlsx', label: 'Excel', icon: FileSpreadsheet, primary: false },
                        { format: 'csv', label: 'CSV', icon: FileText, primary: false },
                    ].map(b => (
                        <a
                            key={b.format}
                            href={exportHref(b.format)}
                            {...(b.format === 'pdf' ? { target: '_blank', rel: 'noopener' } : { download: '' })}
                            className={cn(
                                'flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors',
                                b.primary ? 'bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            )}
                        >
                            <b.icon size={13} /> {b.label}
                        </a>
                    ))}
                </div>
            </div>

            {/* Filters */}
            <form method="GET" className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <label className="space-y-1 min-w-0">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Sent to Accountant from</span>
                    <input type="date" name="from" defaultValue={filters.from} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none" />
                </label>
                <label className="space-y-1 min-w-0">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">To</span>
                    <input type="date" name="to" defaultValue={filters.to} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none" />
                </label>
                <label className="space-y-1 min-w-0">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Status</span>
                    <select name="status" defaultValue={filters.status} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none">
                        <option value="">All statuses</option>
                        {FINANCE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                </label>
                <label className="space-y-1 min-w-0">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Expense type</span>
                    <select name="category" defaultValue={filters.category} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none">
                        <option value="">All expense types</option>
                        {expense.options.categories.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                </label>
                <label className="space-y-1 min-w-0">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Department</span>
                    <select name="department" defaultValue={filters.department} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none">
                        <option value="">All departments</option>
                        {expense.options.departments.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                </label>
                <label className="space-y-1 min-w-0">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">Staff member</span>
                    <select name="staff" defaultValue={filters.createdBy ? String(filters.createdBy) : ''} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none">
                        <option value="">All staff</option>
                        {expense.options.staff.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
                    </select>
                </label>
                <div className="flex gap-2">
                    <button type="submit" className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors">
                        <Filter size={12} /> Apply
                    </button>
                    {isFiltered && (
                        <Link href="/dashboard/finance-reports" className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors text-center">
                            Clear
                        </Link>
                    )}
                </div>
                <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Quick dates:</span>
                    {presets.map(pr => (
                        <Link
                            key={pr.label}
                            href={presetHref(pr.from, pr.to)}
                            className={cn(
                                'px-2.5 py-1 rounded-full border text-[10px] font-bold transition-colors',
                                filters.from === pr.from && filters.to === pr.to ? 'bg-[#0b2a5b] border-[#0b2a5b] text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            )}
                        >
                            {pr.label}
                        </Link>
                    ))}
                </div>
            </form>

            {/* Report heading: what this report covers, as printed on the exports */}
            <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#e3ac3a]">Expense Report by Category</p>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                    <p className="text-sm text-slate-600"><span className="font-black text-[#0b2a5b]">Period:</span> {expense.period.label}</p>
                    <p className="text-sm text-slate-600"><span className="font-black text-[#0b2a5b]">Semester:</span> {expense.semester}</p>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                    {expense.applied.map(a => (
                        <span key={a.label} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-600">
                            <span className="font-black uppercase tracking-widest text-slate-400">{a.label}:</span> {a.value}
                        </span>
                    ))}
                </div>
            </section>

            {/* Headline KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {kpiCards.map(card => (
                    <div
                        key={card.label}
                        className={cn(
                            'rounded-2xl border p-5 shadow-sm min-w-0',
                            card.tone === 'navy' && 'bg-[#0b2a5b] border-blue-900 text-white',
                            card.tone === 'emerald' && 'bg-emerald-50 border-emerald-200',
                            card.tone === 'violet' && 'bg-violet-50 border-violet-200',
                            card.tone === 'gold' && 'bg-amber-50 border-[#e3ac3a]/50',
                        )}
                    >
                        <div className={cn(
                            'flex items-center gap-2 text-[10px] font-black uppercase tracking-widest',
                            card.tone === 'navy' && 'text-blue-200',
                            card.tone === 'emerald' && 'text-emerald-700',
                            card.tone === 'violet' && 'text-violet-700',
                            card.tone === 'gold' && 'text-amber-700',
                        )}>
                            <card.icon size={14} />
                            {card.label}
                        </div>
                        <p className={cn('text-xl md:text-2xl font-black mt-2 break-all', card.tone === 'navy' ? 'text-white' : 'text-slate-900')}>{card.value}</p>
                        <p className={cn('text-[11px] font-medium mt-1', card.tone === 'navy' ? 'text-blue-100/70' : 'text-slate-500')}>{card.note}</p>
                    </div>
                ))}
            </div>

            {/* Secondary statistics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {statCards.map(s => (
                    <div key={s.label} className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-sm min-w-0">
                        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">{s.label}</p>
                        <p className="text-sm md:text-base font-black text-[#0b2a5b] mt-1 break-all">{s.value}</p>
                    </div>
                ))}
            </div>

            {kpis.memosWithoutAmount > 0 && (
                <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                    <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-[11px] font-medium text-amber-900">
                        {kpis.memosWithoutAmount} memo(s) have no total amount and no budget items, so they count as ₦0.00 expected.
                        The Accountant can set the total owed on each memo in the Finance Queue.
                    </p>
                </div>
            )}

            {/* Status + payments by month */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <SectionCard title="By Processing Status" subtitle="Rejected memos are not counted as expected or outstanding">
                    <BreakdownTable rows={report.byStatus} labelHeading="Status" empty="No finance memos match these filters." />
                </SectionCard>
                <SectionCard title="Payments by Month" subtitle="Last 12 months, by payment date">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-slate-50/60">
                                <tr>
                                    <th className={th}>Month</th>
                                    <th className={cn(th, 'text-center')}>Payments</th>
                                    <th className={cn(th, 'text-right')}>Amount</th>
                                    <th className={cn(th, 'w-1/3 hidden sm:table-cell')}><span className="sr-only">Share</span></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {report.paymentsByMonth.map(m => (
                                    <tr key={m.month}>
                                        <td className={td}>{m.label}</td>
                                        <td className={cn(td, 'text-center')}>{m.count}</td>
                                        <td className={cn(td, 'text-right', m.amount > 0 ? 'text-emerald-700' : 'text-slate-300')}>{formatNGN(m.amount)}</td>
                                        <td className="px-4 py-3 hidden sm:table-cell">
                                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${maxMonth > 0 ? (m.amount / maxMonth) * 100 : 0}%` }} />
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </SectionCard>
            </div>

            {/* Expenses grouped by category */}
            <SectionCard
                title="Expenses by Category"
                subtitle={`${expense.totals.count} memo(s) in ${expense.groups.length} expense type(s)${expense.excludesRejected ? '; rejected memos are not included' : ''}. Dates are when each memo was sent to the Accountant.`}
            >
                {expense.groups.length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-400 font-medium">No expenses match these filters.</p>
                ) : (
                    <>
                        <div className="overflow-x-auto border-b border-slate-100">
                            <table className="w-full text-left">
                                <thead className="bg-slate-50/60">
                                    <tr>
                                        <th className={th}>Expense type</th>
                                        <th className={cn(th, 'text-center')}>Memos</th>
                                        <th className={cn(th, 'text-right')}>Amount</th>
                                        <th className={cn(th, 'text-right')}>Amount paid</th>
                                        <th className={cn(th, 'text-right')}>Balance</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {expense.groups.map(g => (
                                        <tr key={g.category}>
                                            <td className={cn(td, 'whitespace-normal')}><a href={`#cat-${encodeURIComponent(g.category)}`} className="text-[#0b2a5b] hover:underline">{g.category}</a></td>
                                            <td className={cn(td, 'text-center')}>{g.lines.length}</td>
                                            <td className={cn(td, 'text-right')}>{formatNGN(g.amount)}</td>
                                            <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(g.paid)}</td>
                                            <td className={cn(td, 'text-right text-violet-700')}>{formatNGN(g.balance)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-slate-50 border-t-2 border-slate-200">
                                    <tr>
                                        <td className={cn(td, 'font-black text-[#0b2a5b]')}>Grand total</td>
                                        <td className={cn(td, 'text-center font-black')}>{expense.totals.count}</td>
                                        <td className={cn(td, 'text-right font-black')}>{formatNGN(expense.totals.amount)}</td>
                                        <td className={cn(td, 'text-right font-black text-emerald-700')}>{formatNGN(expense.totals.paid)}</td>
                                        <td className={cn(td, 'text-right font-black text-violet-700')}>{formatNGN(expense.totals.balance)}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                        <div className="hidden lg:block print:block overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-slate-50/60">
                                    <tr>
                                        <th className={th}>Date</th>
                                        <th className={th}>Memo</th>
                                        <th className={th}>Requested by</th>
                                        <th className={th}>Department</th>
                                        <th className={th}>Status</th>
                                        <th className={cn(th, 'text-right')}>Amount</th>
                                        <th className={cn(th, 'text-right')}>Amount paid</th>
                                    </tr>
                                </thead>
                                {expense.groups.map(g => (
                                    <tbody key={g.category} id={`cat-${encodeURIComponent(g.category)}`} className="divide-y divide-slate-100 border-t border-slate-200">
                                        <tr className="bg-[#0b2a5b]/[0.04]">
                                            <td colSpan={7} className="px-4 py-2.5 text-xs font-black text-[#0b2a5b]">
                                                {g.category} <span className="ml-2 text-[10px] font-semibold text-slate-400">{g.lines.length} memo(s)</span>
                                            </td>
                                        </tr>
                                        {g.lines.map(l => (
                                            <tr key={l.processingId} className="hover:bg-slate-50/60">
                                                <td className={cn(td, 'text-slate-500')}>{formatDate(`${lagosDay(l.date)}T12:00:00`)}</td>
                                                <td className="px-4 py-3 min-w-[14rem]">
                                                    <Link href={`/dashboard/memos/${l.uuid}`} className="text-xs font-black text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline break-words">{l.title}</Link>
                                                    <p className="text-[10px] font-mono text-slate-400 mt-0.5">{l.reference || '—'}</p>
                                                </td>
                                                <td className={cn(td, 'whitespace-normal min-w-[9rem]')}>{l.initiatedBy}</td>
                                                <td className={cn(td, 'whitespace-normal min-w-[8rem] text-slate-500')}>{l.department}</td>
                                                <td className="px-4 py-3"><span className={statusBadge(l.status)}>{l.status}</span></td>
                                                <td className={cn(td, 'text-right')}>{formatNGN(l.amount)}</td>
                                                <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(l.paid)}</td>
                                            </tr>
                                        ))}
                                        <tr className="bg-slate-50">
                                            <td colSpan={5} className={cn(td, 'font-black text-[#0b2a5b]')}>Total: {g.category}</td>
                                            <td className={cn(td, 'text-right font-black')}>{formatNGN(g.amount)}</td>
                                            <td className={cn(td, 'text-right font-black text-emerald-700')}>{formatNGN(g.paid)}</td>
                                        </tr>
                                    </tbody>
                                ))}
                            </table>
                        </div>
                        {/* Phones and tablets: a heading per category, then one card per memo */}
                        <div className="lg:hidden print:hidden">
                            {expense.groups.map(g => (
                                <section key={g.category} className="border-t border-slate-200">
                                    <div className="flex items-baseline justify-between gap-3 bg-[#f3f5f9] px-4 py-2.5">
                                        <p className="min-w-0 text-xs font-black text-[#0b2a5b] break-words">
                                            {g.category} <span className="ml-1 text-[10px] font-semibold text-slate-400">{g.lines.length} memo(s)</span>
                                        </p>
                                        <p className="shrink-0 text-xs font-black text-slate-700">{formatNGN(g.amount)}</p>
                                    </div>
                                    <MobileCardList>
                                        {g.lines.map(l => (
                                            <MobileCard
                                                key={l.processingId}
                                                href={`/dashboard/memos/${l.uuid}`}
                                                eyebrow={l.reference || undefined}
                                                title={l.title}
                                                subtitle={<>{l.initiatedBy}{l.department ? ` · ${l.department}` : ''}</>}
                                                badge={<span className={statusBadge(l.status)}>{l.status}</span>}
                                                fields={[
                                                    { label: 'Amount', value: formatNGN(l.amount) },
                                                    { label: 'Paid', value: formatNGN(l.paid), tone: 'paid', numeric: true },
                                                    { label: 'Date', value: formatDate(`${lagosDay(l.date)}T12:00:00`), tone: 'muted' },
                                                ]}
                                            />
                                        ))}
                                        <MobileCard
                                            highlight
                                            title={`Total: ${g.category}`}
                                            fields={[
                                                { label: 'Amount', value: formatNGN(g.amount), tone: 'strong' },
                                                { label: 'Paid', value: formatNGN(g.paid), tone: 'paid', numeric: true },
                                            ]}
                                        />
                                    </MobileCardList>
                                </section>
                            ))}
                        </div>
                    </>
                )}
            </SectionCard>

            {/* Department + vendor */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <SectionCard title="By Department">
                    <BreakdownTable rows={report.byDepartment} labelHeading="Department" empty="No active finance memos." />
                </SectionCard>
                <SectionCard
                    title="By Vendor"
                    subtitle="Invoice amount, amount paid and balance owed to each registered vendor"
                    action={
                        <div className="flex gap-4">
                            <Link href="/dashboard/vendor-report" className="text-[10px] font-black uppercase tracking-widest text-[#1a5aa6] hover:underline">Vendor report</Link>
                            <Link href="/dashboard/vendors" className="text-[10px] font-black uppercase tracking-widest text-[#1a5aa6] hover:underline">Manage vendors</Link>
                        </div>
                    }
                >
                    <BreakdownTable rows={report.byVendor} labelHeading="Vendor" empty="No active finance memos." />
                </SectionCard>
            </div>

            {/* Outstanding obligations */}
            <SectionCard
                title="Outstanding Obligations"
                subtitle={`Largest balances first${report.topOutstanding.length === 20 ? ' (top 20; export for the full list)' : ''}`}
            >
                {report.topOutstanding.length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-400 font-medium">Nothing is outstanding for these filters.</p>
                ) : (
                    <>
                    <div className="hidden lg:block print:block overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-slate-50/60">
                                <tr>
                                    <th className={th}>Memo</th>
                                    <th className={th}>Requested by</th>
                                    <th className={th}>Payee</th>
                                    <th className={th}>Status</th>
                                    <th className={cn(th, 'text-right')}>Expected</th>
                                    <th className={cn(th, 'text-right')}>Paid</th>
                                    <th className={cn(th, 'text-right')}>Balance</th>
                                    <th className={cn(th, 'text-right')}>In queue</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {report.topOutstanding.map(o => (
                                    <tr key={o.processingId} className="hover:bg-slate-50/60">
                                        <td className="px-4 py-3 min-w-[14rem]">
                                            <Link href={`/dashboard/memos/${o.uuid}`} className="text-xs font-black text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline break-words">{o.title}</Link>
                                            <p className="text-[10px] font-mono text-slate-400 mt-0.5">{o.reference || '—'}</p>
                                        </td>
                                        <td className={cn(td, 'whitespace-normal min-w-[8rem]')}>
                                            {o.initiatedBy}
                                            {o.department && <p className="text-[10px] font-semibold text-slate-400">{o.department}</p>}
                                        </td>
                                        <td className={cn(td, 'whitespace-normal min-w-[8rem]')}>{o.payee || <span className="text-slate-300">Not set</span>}</td>
                                        <td className="px-4 py-3"><span className={statusBadge(o.status)}>{o.status}</span></td>
                                        <td className={cn(td, 'text-right')}>{formatNGN(o.expected)}</td>
                                        <td className={cn(td, 'text-right text-emerald-700')}>{formatNGN(o.paid)}</td>
                                        <td className={cn(td, 'text-right text-violet-700 font-black')}>{formatNGN(o.balance)}</td>
                                        <td className={cn(td, 'text-right', o.daysSinceRouted > 30 ? 'text-rose-600' : 'text-slate-500')}>
                                            <span className="inline-flex items-center gap-1"><Hourglass size={11} />{o.daysSinceRouted}d</span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <MobileCardList>
                        {report.topOutstanding.map(o => (
                            <MobileCard
                                key={o.processingId}
                                href={`/dashboard/memos/${o.uuid}`}
                                eyebrow={o.reference || undefined}
                                title={o.title}
                                subtitle={<>{o.initiatedBy}{o.department ? ` · ${o.department}` : ''}</>}
                                badge={<span className={statusBadge(o.status)}>{o.status}</span>}
                                fields={[
                                    { label: 'Balance', value: formatNGN(o.balance), tone: 'balance' },
                                    { label: 'In queue', value: `${o.daysSinceRouted} days`, tone: o.daysSinceRouted > 30 ? 'danger' : 'muted', numeric: true },
                                    { label: 'Expected', value: formatNGN(o.expected) },
                                    { label: 'Paid', value: formatNGN(o.paid), tone: 'paid', numeric: true },
                                    { label: 'Payee', value: o.payee || 'Not set', tone: o.payee ? 'default' : 'muted', wide: true },
                                ]}
                            />
                        ))}
                    </MobileCardList>
                    </>
                )}
            </SectionCard>

            {/* Recent payments */}
            <SectionCard title="Recent Payments" subtitle="The 20 most recent payments on these memos">
                {report.recentPayments.length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-400 font-medium">No payments have been recorded yet.</p>
                ) : (
                    <>
                    <div className="hidden lg:block print:block overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-slate-50/60">
                                <tr>
                                    <th className={th}>Date</th>
                                    <th className={th}>Voucher</th>
                                    <th className={th}>Memo</th>
                                    <th className={th}>Payee</th>
                                    <th className={cn(th, 'text-right')}>Amount</th>
                                    <th className={th}>Note</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {report.recentPayments.map(p => (
                                    <tr key={p.id} className="hover:bg-slate-50/60">
                                        <td className={td}>{formatDate(p.paidAt)}</td>
                                        <td className="px-4 py-3"><span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 whitespace-nowrap">{p.voucher}</span></td>
                                        <td className="px-4 py-3 min-w-[12rem]">
                                            <Link href={`/dashboard/memos/${p.uuid}`} className="text-xs font-black text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline break-words">{p.title}</Link>
                                            <p className="text-[10px] font-mono text-slate-400 mt-0.5">{p.reference || '—'}</p>
                                        </td>
                                        <td className={cn(td, 'whitespace-normal min-w-[8rem]')}>{p.payee || '—'}</td>
                                        <td className={cn(td, 'text-right text-emerald-700 font-black')}>{formatNGN(p.amount)}</td>
                                        <td className="px-4 py-3 text-[11px] text-slate-500 font-medium min-w-[10rem]">{p.note || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <MobileCardList>
                        {report.recentPayments.map(p => (
                            <MobileCard
                                key={p.id}
                                href={`/dashboard/memos/${p.uuid}`}
                                eyebrow={p.reference || undefined}
                                title={p.title}
                                subtitle={p.payee ? `Paid to ${p.payee}` : undefined}
                                badge={<span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 whitespace-nowrap">{p.voucher}</span>}
                                fields={[
                                    { label: 'Amount', value: formatNGN(p.amount), tone: 'paid' },
                                    { label: 'Date', value: formatDate(p.paidAt), numeric: true },
                                    ...(p.note ? [{ label: 'Note', value: p.note, wide: true, tone: 'muted' as const }] : []),
                                ]}
                            />
                        ))}
                    </MobileCardList>
                    </>
                )}
            </SectionCard>
        </div>
    );
}
