export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { auth } from '@/auth';
import { AlertCircle, ArrowUpRight, HandCoins } from 'lucide-react';
import { cn } from '@/lib/utils';
import { canViewFinanceReports } from '@/lib/finance-report';
import { getImprestReport, getImprestsForHolder, type ImprestReport } from '@/lib/imprest';
import ImprestReportTable, { ImprestBreakdown } from '@/components/reports/ImprestReportTable';
import ImprestHeadsReportSection from '@/components/reports/ImprestHeadsReportSection';
import { academicSession, getImprestHeadsReport, type HeadsReport } from '@/lib/imprest-heads-report';
import { getActiveSemester, todayLagos } from '@/lib/expense-report';

export const metadata = {
    title: 'Imprest | CUA Memo System',
    description: 'Imprest given to staff, what has been spent and the balance in hand',
};

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Tiles({ given, spent, balance, extra }: { given: number; spent: number; balance: number; extra?: { label: string; value: string } }) {
    const tiles = [
        { label: 'Amount given', value: formatNGN(given), tone: 'text-emerald-700' },
        { label: 'Amount spent', value: formatNGN(spent), tone: 'text-rose-700' },
        { label: 'Balance in hand', value: formatNGN(balance), tone: 'text-[#0b2a5b]' },
        ...(extra ? [{ ...extra, tone: 'text-[#0b2a5b]' }] : []),
    ];
    return (
        <div className={cn('grid grid-cols-2 gap-3', extra ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
            {tiles.map(t => (
                <div key={t.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">{t.label}</p>
                    <p className={cn('mt-1 text-lg md:text-xl font-black tracking-tight truncate', t.tone)}>{t.value}</p>
                </div>
            ))}
        </div>
    );
}

export default async function ImprestPage({
    searchParams,
}: {
    searchParams: Promise<{ from?: string; to?: string }>;
}) {
    const session = await auth();
    if (!session?.user?.id) return null;
    const userId = parseInt(session.user.id);
    const isFinance = canViewFinanceReports(session);

    let report: ImprestReport | null = null;
    let heads: HeadsReport | null = null;
    let presets: { label: string; from: string; to: string }[] = [];
    let setupMissing = false;
    if (isFinance) {
        const sp = await searchParams;
        const today = todayLagos();
        const thisSession = academicSession(today);
        const lastSession = academicSession(today, -1);
        const sessionLabel = (x: { from: string; to: string }) => `${x.from.slice(0, 4)}/${x.to.slice(0, 4)} session`;
        try {
            const [r, h, sem] = await Promise.all([
                getImprestReport(),
                getImprestHeadsReport({ from: sp.from, to: sp.to }),
                getActiveSemester(),
            ]);
            report = r;
            heads = h;
            presets = [
                { label: `This session (${sessionLabel(thisSession)})`, ...thisSession },
                { label: `Last session (${sessionLabel(lastSession)})`, ...lastSession },
                ...(sem ? [{ label: `This semester (${sem.label})`, from: sem.from, to: sem.to }] : []),
            ];
        } catch (e) {
            if ((e as { code?: string })?.code === 'ER_NO_SUCH_TABLE') setupMissing = true;
            else throw e;
        }
    }
    const mine = isFinance ? [] : await getImprestsForHolder(userId);
    const myTotals = mine.reduce((a, i) => ({ given: a.given + i.given, spent: a.spent + i.spent }), { given: 0, spent: 0 });

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                        <HandCoins size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-3xl font-medium tracking-tight text-[#0b2a5b] font-display">{isFinance ? 'Imprest Report' : 'My Imprest'}</h1>
                        <p className="text-xs text-slate-500 font-medium">
                            {isFinance
                                ? 'Money advanced to each holder, what they have spent, and the balance they should still have in hand.'
                                : 'Money advanced to you. Record each expense on the memo so your balance stays correct.'}
                        </p>
                    </div>
                </div>
            </div>

            {setupMissing && (
                <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                    <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-[11px] font-medium text-amber-900">Imprest is not set up yet. Ask the system administrator to run migrations/20261202_imprest.sql.</p>
                </div>
            )}

            {report && (
                <>
                    <Tiles given={report.totals.given} spent={report.totals.spent} balance={report.totals.balance} extra={{ label: 'Holders', value: String(report.holders.length) }} />
                    {heads && <ImprestHeadsReportSection report={heads} presets={presets} />}
                    <ImprestReportTable report={report} />
                </>
            )}

            {!isFinance && (
                mine.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-14 text-center">
                        <p className="text-sm font-bold text-[#0b2a5b]">You have no imprest</p>
                        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">When the Accountant marks one of your memos as imprest, it appears here and you can record what you spend from it.</p>
                    </div>
                ) : (
                    <>
                        <Tiles given={myTotals.given} spent={myTotals.spent} balance={myTotals.given - myTotals.spent} />
                        <div className="space-y-4">
                            {mine.map(i => (
                                <div key={i.id} className="space-y-2">
                                    <ImprestBreakdown imprest={i} />
                                    <Link href={`/dashboard/memos/${i.memoUuid}`} className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#1a5aa6] hover:underline">
                                        Record spending on this memo <ArrowUpRight size={12} />
                                    </Link>
                                </div>
                            ))}
                        </div>
                    </>
                )
            )}
        </div>
    );
}
