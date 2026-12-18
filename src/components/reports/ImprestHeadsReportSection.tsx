import Link from 'next/link';
import { FileDown, FileSpreadsheet, Filter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MobileCard, MobileCardList } from '@/components/ui/MobileCard';
import type { HeadsReport } from '@/lib/imprest-heads-report';

// Individual Expenses Head Report on the Imprest page, as in the Accountant's template
// (docs/resources/Expenses Head Report PER SEMESTER.pdf). Server component: plain links and a GET form.

const money = (n: number) => n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const naira = (n: number) => `₦${money(n)}`;
const th = 'px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-white text-center align-middle';
const td = 'px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap';
const field = 'w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none';

export default function ImprestHeadsReportSection({
    report,
    presets,
}: {
    report: HeadsReport;
    presets: { label: string; from: string; to: string }[];
}) {
    const { semesters, sections, grand, period, hasOther } = report;
    const q = `from=${period.from}&to=${period.to}`;
    const semHeads = [
        ...semesters.map(sm => ({ key: sm.code, top: `Semester ${sm.code}`, sub: `(${sm.span})` })),
        ...(hasOther ? [{ key: 'other', top: 'Other dates', sub: '' }] : []),
    ];

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-black text-[#0b2a5b]">Individual Expenses Head Report</h2>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                        For the Period: <span className="font-bold text-[#0b2a5b]">{period.label}</span> ({period.semesterList}). Spending recorded by holders, by expense head.
                    </p>
                </div>
                <div className="flex gap-2">
                    <a href={`/api/imprest/export?format=pdf&${q}`} target="_blank" rel="noopener" className="flex items-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors shadow-md">
                        <FileDown size={13} /> PDF
                    </a>
                    <a href={`/api/imprest/export?format=xlsx&${q}`} download className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors">
                        <FileSpreadsheet size={13} /> Excel
                    </a>
                </div>
            </div>

            <form method="GET" className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-end gap-3">
                <label className="space-y-1">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">From</span>
                    <input type="date" name="from" defaultValue={period.from} className={field} />
                </label>
                <label className="space-y-1">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-slate-400">To</span>
                    <input type="date" name="to" defaultValue={period.to} className={field} />
                </label>
                <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors">
                    <Filter size={12} /> Show
                </button>
                <div className="flex flex-wrap items-center gap-2">
                    {presets.map(p => (
                        <Link
                            key={p.label}
                            href={`/dashboard/imprest?from=${p.from}&to=${p.to}`}
                            className={cn(
                                'px-2.5 py-1 rounded-full border text-[10px] font-bold transition-colors',
                                p.from === period.from && p.to === period.to ? 'bg-[#0b2a5b] border-[#0b2a5b] text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            )}
                        >
                            {p.label}
                        </Link>
                    ))}
                </div>
            </form>

            <div className="hidden lg:block print:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0b2a5b]">
                        <tr>
                            <th className={cn(th, 'w-12')}>S/N</th>
                            <th className={cn(th, 'text-left')}>Expenses Head</th>
                            {semHeads.map(h => (
                                <th key={h.key} className={th}>
                                    {h.top}
                                    {h.sub && <span className="block font-semibold normal-case tracking-normal text-blue-100">{h.sub}</span>}
                                    <span className="block font-semibold text-blue-100">(₦)</span>
                                </th>
                            ))}
                            <th className={th}>Total<span className="block font-semibold text-blue-100">(₦)</span></th>
                            <th className={th}>% of Total</th>
                        </tr>
                    </thead>
                    {sections.map(sec => (
                        <tbody key={sec.key} className="divide-y divide-slate-100">
                            <tr className="bg-[#dbe8f7]">
                                <td colSpan={semHeads.length + 4} className="px-3 py-2 text-xs font-black text-[#0b2a5b]">{sec.key}. {sec.title}</td>
                            </tr>
                            {sec.rows.map(r => (
                                <tr key={r.sn}>
                                    <td className={cn(td, 'text-center')}>{r.sn}</td>
                                    <td className={cn(td, 'whitespace-normal min-w-[14rem]')}>{r.head}</td>
                                    {r.bySemester.map((v, i) => <td key={i} className={cn(td, 'text-right', v === 0 && 'text-slate-300')}>{money(v)}</td>)}
                                    <td className={cn(td, 'text-right font-black', r.total === 0 && 'text-slate-300')}>{money(r.total)}</td>
                                    <td className={cn(td, 'text-right')}>{r.percent.toFixed(1)}%</td>
                                </tr>
                            ))}
                            <tr className="bg-[#c5daf2]">
                                <td className={td} />
                                <td className={cn(td, 'font-black text-[#0b2a5b]')}>Total {sec.title} ({sec.key})</td>
                                {sec.bySemester.map((v, i) => <td key={i} className={cn(td, 'text-right font-black')}>{money(v)}</td>)}
                                <td className={cn(td, 'text-right font-black')}>{money(sec.total)}</td>
                                <td className={cn(td, 'text-right font-black')}>{sec.percent.toFixed(1)}%</td>
                            </tr>
                        </tbody>
                    ))}
                    <tfoot className="bg-[#0b2a5b]">
                        <tr>
                            <td className={td} />
                            <td className={cn(td, 'font-black text-white text-sm')}>Grand Total ({sections.map(x => x.key).join(' + ')})</td>
                            {grand.bySemester.map((v, i) => <td key={i} className={cn(td, 'text-right font-black text-white')}>{money(v)}</td>)}
                            <td className={cn(td, 'text-right font-black text-white')}>{money(grand.total)}</td>
                            <td className={cn(td, 'text-right font-black text-white')}>{grand.total > 0 ? '100.0%' : '0.0%'}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>

            {/* Phones and tablets: a heading per section, one card per expense head with its semester amounts */}
            <div className="lg:hidden print:hidden">
                {sections.map(sec => (
                    <section key={sec.key} className="border-b border-slate-200">
                        <div className="flex items-baseline justify-between gap-3 bg-[#dbe8f7] px-4 py-2.5">
                            <p className="min-w-0 text-xs font-black text-[#0b2a5b] break-words">{sec.key}. {sec.title}</p>
                            <p className="shrink-0 text-xs font-black text-[#0b2a5b]">{naira(sec.total)}</p>
                        </div>
                        <MobileCardList>
                            {sec.rows.map(r => (
                                <MobileCard
                                    key={r.sn}
                                    eyebrow={`No. ${r.sn}`}
                                    title={r.head}
                                    badge={<>
                                        <span className={cn('text-xs font-black', r.total === 0 ? 'text-slate-300' : 'text-[#0b2a5b]')}>{naira(r.total)}</span>
                                        <span className="text-[10px] font-bold text-slate-400">{r.percent.toFixed(1)}% of total</span>
                                    </>}
                                    fields={semHeads.map((h, i) => ({
                                        label: h.top,
                                        value: money(r.bySemester[i] ?? 0),
                                        tone: (r.bySemester[i] ?? 0) === 0 ? 'muted' as const : 'default' as const,
                                    }))}
                                />
                            ))}
                            <MobileCard
                                highlight
                                className="bg-[#c5daf2]/60"
                                title={`Total ${sec.title} (${sec.key})`}
                                badge={<span className="text-[10px] font-bold text-slate-500">{sec.percent.toFixed(1)}%</span>}
                                fields={[
                                    ...semHeads.map((h, i) => ({ label: h.top, value: money(sec.bySemester[i] ?? 0) })),
                                    { label: 'Total', value: naira(sec.total), tone: 'strong' as const },
                                ]}
                            />
                        </MobileCardList>
                    </section>
                ))}
                <div className="bg-[#0b2a5b] px-4 py-3.5 text-white">
                    <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 text-xs font-black break-words">Grand Total ({sections.map(x => x.key).join(' + ')})</p>
                        <p className="shrink-0 text-sm font-black">{naira(grand.total)}</p>
                    </div>
                    {semHeads.length > 0 && (
                        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                            {semHeads.map((h, i) => (
                                <div key={h.key}>
                                    <dt className="text-[10px] font-bold uppercase tracking-wider text-blue-200">{h.top}</dt>
                                    <dd className="text-xs font-bold">{money(grand.bySemester[i] ?? 0)}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-5">
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <p className="bg-[#0b2a5b] px-4 py-2 text-xs font-black text-white">Report Summary</p>
                    <table className="w-full">
                        <tbody className="divide-y divide-slate-100">
                            {sections.map(sec => (
                                <tr key={sec.key}>
                                    <td className={cn(td, 'font-black')}>Total {sec.title}</td>
                                    <td className={cn(td, 'text-right font-black')}>{naira(sec.total)}</td>
                                    <td className={cn(td, 'text-right text-slate-500')}>({sec.percent.toFixed(1)}%)</td>
                                </tr>
                            ))}
                            <tr className="bg-[#dbe8f7]">
                                <td className={cn(td, 'font-black text-[#0b2a5b]')}>Grand Total Expenses</td>
                                <td className={cn(td, 'text-right font-black text-[#0b2a5b]')}>{naira(grand.total)}</td>
                                <td className={cn(td, 'text-right text-slate-500')}>({grand.total > 0 ? '100.0' : '0.0'}%)</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <p className="bg-[#0b2a5b] px-4 py-2 text-xs font-black text-white">Key Observations</p>
                    <ul className="list-disc pl-8 pr-4 py-3 space-y-1.5 text-xs text-slate-700 font-medium">
                        {report.observations.map((o, i) => <li key={i}>{o}</li>)}
                    </ul>
                </div>
            </div>
        </section>
    );
}
