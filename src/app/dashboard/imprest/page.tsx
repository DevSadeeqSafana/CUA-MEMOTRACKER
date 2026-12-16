export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { AlertCircle, HandCoins } from 'lucide-react';
import { canViewFinanceReports } from '@/lib/finance-report';
import { getImprestReport, type ImprestReport } from '@/lib/imprest';
import ImprestReportTable from '@/components/reports/ImprestReportTable';
import ImprestTiles from '@/components/imprest/ImprestTiles';
import ImprestHeadsReportSection from '@/components/reports/ImprestHeadsReportSection';
import { academicSession, getImprestHeadsReport, type HeadsReport } from '@/lib/imprest-heads-report';
import { getActiveSemester, todayLagos } from '@/lib/expense-report';

export const metadata = {
    title: 'Imprest Report | CUA Memo System',
    description: 'Imprest given to staff, what has been spent and the balance in hand',
};

export default async function ImprestPage({
    searchParams,
}: {
    searchParams: Promise<{ from?: string; to?: string }>;
}) {
    const session = await auth();
    if (!session?.user?.id) return null;
    // Staff see the imprests they manage; this page is the Finance report
    if (!canViewFinanceReports(session)) redirect('/dashboard/imprest/manager');

    let report: ImprestReport | null = null;
    let heads: HeadsReport | null = null;
    let presets: { label: string; from: string; to: string }[] = [];
    let setupMissing = false;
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

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                        <HandCoins size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-3xl font-medium tracking-tight text-[#0b2a5b] font-display">Imprest Report</h1>
                        <p className="text-xs text-slate-500 font-medium">
                            Money advanced to each Imprest Manager, what the Accountant has approved as spent, what is awaiting review, and the balance they should still have in hand.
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
                    <ImprestTiles given={report.totals.given} spent={report.totals.spent} pending={report.totals.pending} balance={report.totals.balance} extra={{ label: 'Imprest managers', value: String(report.holders.length) }} />
                    {heads && <ImprestHeadsReportSection report={heads} presets={presets} />}
                    <ImprestReportTable report={report} />
                </>
            )}
        </div>
    );
}
