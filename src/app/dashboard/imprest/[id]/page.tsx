export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { ArrowUpRight, HandCoins } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { canViewFinanceReports } from '@/lib/finance-report';
import { getImprest } from '@/lib/imprest';
import BackButton from '@/components/ui/BackButton';
import ImprestTiles from '@/components/imprest/ImprestTiles';
import ImprestExpenseForm from '@/components/imprest/ImprestExpenseForm';
import ImprestExpenseList from '@/components/imprest/ImprestExpenseList';

export const metadata = {
    title: 'Imprest | CUA Memo System',
};

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function ImprestDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.id) return null;
    const userId = parseInt(session.user.id);
    const { id } = await params;

    const imprest = await getImprest(Number(id));
    if (!imprest) notFound();

    const roles: string[] = (session.user as { role?: string[] }).role || [];
    const isManager = imprest.holderId === userId;
    const canReview = roles.includes('Accountant') || roles.includes('Administrator')
        || String(session.user.email || '').toLowerCase().includes('chidi.ojiako');
    if (!isManager && !canViewFinanceReports(session)) notFound();

    const released = imprest.given > 0;
    // Newest first, so a fresh entry or a rejection is at the top
    const expenses = [...imprest.expenses].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            <BackButton fallback={isManager ? '/dashboard/imprest/manager' : '/dashboard/imprest'} />

            <div className="bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                        <HandCoins size={18} />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700">Imprest</p>
                        <h1 className="text-xl md:text-2xl font-medium tracking-tight text-[#0b2a5b] font-display break-words">{imprest.title}</h1>
                        <p className="text-xs text-slate-500 font-medium">
                            Imprest Manager: <span className="font-bold text-slate-700">{imprest.holderName}</span>
                            {imprest.department && <> · {imprest.department}</>}
                            {' '}· Marked on {formatDate(imprest.markedAt)}
                        </p>
                    </div>
                </div>
                <Link href={`/dashboard/memos/${imprest.memoUuid}`} className="inline-flex items-center gap-1 self-start md:self-center text-[10px] font-black uppercase tracking-widest text-[#1a5aa6] hover:underline shrink-0">
                    Open memo {imprest.reference ? `(${imprest.reference})` : ''} <ArrowUpRight size={12} />
                </Link>
            </div>

            <ImprestTiles given={imprest.given} spent={imprest.spent} pending={imprest.pending} balance={imprest.balance} />

            {/* Main work on the left, reference panel on the right (stacked on smaller screens) */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_21rem] gap-6 items-start">
                <div className="min-w-0 space-y-6">
                    {isManager && released && (
                        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3">
                            <div>
                                <h2 className="text-sm font-black text-[#0b2a5b]">Record what you spent</h2>
                                <p className="text-[11px] text-slate-500 font-medium">Describe the purchase and attach the proof of payment, pictures of the items and any other evidence. The Accountant reviews each entry.</p>
                            </div>
                            <ImprestExpenseForm imprestId={imprest.id} available={imprest.balance} />
                        </section>
                    )}

                    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3">
                        <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Spending recorded ({imprest.expenses.length})
                            {imprest.pendingCount > 0 && <span className="ml-2 text-amber-600">{imprest.pendingCount} awaiting review</span>}
                            {imprest.rejectedCount > 0 && <span className="ml-2 text-rose-600">{imprest.rejectedCount} rejected</span>}
                        </h2>
                        <ImprestExpenseList
                            imprestId={imprest.id}
                            expenses={expenses}
                            balance={imprest.balance}
                            isManager={isManager}
                            canReview={canReview}
                        />
                    </section>
                </div>

                {/* Side panel: shown first on small screens, pinned beside the work on wide ones */}
                <aside className="order-first xl:order-none space-y-6 xl:sticky xl:top-24">
                    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3">
                        <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Money released</h2>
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
                                {imprest.releases.length > 1 && (
                                    <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 rounded-b-xl">
                                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Total given</span>
                                        <span className="text-sm font-black text-emerald-700">{formatNGN(imprest.given)}</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>

                    <section className="hidden xl:block bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3">
                        <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-400">How it works</h2>
                        <ol className="space-y-2.5 text-[11px] font-medium text-slate-600">
                            <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0b2a5b] text-[10px] font-black text-white">1</span>Record each purchase with its proof of payment.</li>
                            <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0b2a5b] text-[10px] font-black text-white">2</span>The Accountant approves it, or rejects it with a reason you can correct.</li>
                            <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0b2a5b] text-[10px] font-black text-white">3</span>Spending comes off the balance in hand as soon as it is recorded; a rejected entry gives its amount back until it is corrected.</li>
                        </ol>
                    </section>
                </aside>
            </div>
        </div>
    );
}
