export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { ArrowUpRight, ClipboardCheck } from 'lucide-react';
import { getImprestsAwaitingReview } from '@/lib/imprest';
import ImprestExpenseList from '@/components/imprest/ImprestExpenseList';

export const metadata = {
    title: 'Review Imprest Submissions | CUA Memo System',
    description: 'Imprest spending waiting for the Accountant to approve or reject',
};

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function ImprestReviewPage() {
    const session = await auth();
    if (!session?.user?.id) return null;
    const userId = parseInt(session.user.id);
    const roles: string[] = (session.user as { role?: string[] }).role || [];
    const canReview = roles.includes('Accountant') || roles.includes('Administrator')
        || String(session.user.email || '').toLowerCase().includes('chidi.ojiako');
    if (!canReview) redirect('/dashboard/imprest/manager');

    const queue = await getImprestsAwaitingReview();
    const entries = queue.reduce((n, i) => n + i.expenses.length, 0);
    const amount = queue.reduce((n, i) => n + i.pending, 0);

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                        <ClipboardCheck size={18} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl md:text-3xl font-medium tracking-tight text-[#0b2a5b] font-display">Review Submissions</h1>
                        <p className="text-xs text-slate-500 font-medium">Check each purchase against its evidence, then approve it or reject it with a reason.</p>
                    </div>
                </div>
                {entries > 0 && (
                    <p className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 self-start md:self-center">
                        {entries} entr{entries === 1 ? 'y' : 'ies'} · {formatNGN(amount)} awaiting review
                    </p>
                )}
            </div>

            {queue.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-14 text-center">
                    <p className="text-sm font-bold text-[#0b2a5b]">Nothing to review</p>
                    <p className="text-xs text-slate-500 mt-1">New imprest spending appears here when an Imprest Manager submits it.</p>
                </div>
            ) : (
                <div className="space-y-5">
                    {queue.map(i => (
                        <section key={i.id} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <Link href={`/dashboard/imprest/${i.id}`} className="text-sm font-black text-[#0b2a5b] hover:text-[#1a5aa6] hover:underline break-words">{i.title}</Link>
                                    <p className="text-[11px] text-slate-500 font-medium">
                                        {i.holderName}{i.department ? ` · ${i.department}` : ''} · <span className="font-mono">{i.reference || '—'}</span>
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold">
                                    <span className="text-emerald-700">Given {formatNGN(i.given)}</span>
                                    <span className="text-rose-700">Approved {formatNGN(i.spent)}</span>
                                    <Link href={`/dashboard/imprest/${i.id}`} className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#1a5aa6] hover:underline">
                                        Full history <ArrowUpRight size={12} />
                                    </Link>
                                </div>
                            </div>
                            <div className="p-5">
                                <ImprestExpenseList
                                    imprestId={i.id}
                                    expenses={i.expenses}
                                    balance={i.balance}
                                    isManager={i.holderId === userId}
                                    canReview
                                />
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}
