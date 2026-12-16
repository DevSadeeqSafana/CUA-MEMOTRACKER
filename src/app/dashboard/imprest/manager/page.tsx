export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { auth } from '@/auth';
import { ArrowRight, HandCoins } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { getImprestsForHolder } from '@/lib/imprest';
import ImprestTiles from '@/components/imprest/ImprestTiles';

export const metadata = {
    title: 'Imprest Manager | CUA Memo System',
    description: 'Imprests you manage: record what the money was spent on, with evidence',
};

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function ImprestManagerPage() {
    const session = await auth();
    if (!session?.user?.id) return null;
    const userId = parseInt(session.user.id);

    const mine = await getImprestsForHolder(userId);
    const totals = mine.reduce(
        (a, i) => ({ given: a.given + i.given, spent: a.spent + i.spent, pending: a.pending + i.pending, balance: a.balance + i.balance }),
        { given: 0, spent: 0, pending: 0, balance: 0 }
    );
    // Imprests needing the manager's attention first: rejected entries, then money still in hand
    const ordered = [...mine].sort((a, b) => b.rejectedCount - a.rejectedCount || b.balance - a.balance || b.markedAt.localeCompare(a.markedAt));

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans">
            <div className="flex items-center gap-3.5 bg-white p-5 md:p-6 border border-slate-200 shadow-sm rounded-xl">
                <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                    <HandCoins size={18} />
                </div>
                <div className="min-w-0">
                    <h1 className="text-xl md:text-3xl font-medium tracking-tight text-[#0b2a5b] font-display">Imprest Manager</h1>
                    <p className="text-xs text-slate-500 font-medium">Money advanced to you. Record each purchase with its proof of payment and pictures; the Accountant reviews every entry.</p>
                </div>
            </div>

            {mine.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-14 text-center">
                    <p className="text-sm font-bold text-[#0b2a5b]">You do not manage any imprest</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">When the Accountant marks one of your memos as imprest, it appears here and you can record what you spend from it.</p>
                </div>
            ) : (
                <>
                    <ImprestTiles {...totals} />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {ordered.map(i => (
                            <Link
                                key={i.id}
                                href={`/dashboard/imprest/${i.id}`}
                                className={cn(
                                    'group block bg-white border rounded-2xl shadow-sm p-5 hover:shadow-md hover:-translate-y-0.5 transition',
                                    i.rejectedCount > 0 ? 'border-rose-200' : 'border-slate-200'
                                )}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-black text-[#0b2a5b] break-words group-hover:text-[#1a5aa6]">{i.title}</p>
                                        <p className="text-[10px] font-mono text-slate-400">{i.reference || '—'} · {formatDate(i.markedAt)}</p>
                                    </div>
                                    <ArrowRight size={16} className="text-slate-300 group-hover:text-[#1a5aa6] group-hover:translate-x-0.5 transition shrink-0 mt-1" />
                                </div>
                                <dl className="mt-4 grid grid-cols-2 min-[400px]:grid-cols-3 gap-2">
                                    <div>
                                        <dt className="text-[9px] font-black uppercase tracking-widest text-slate-400">Given</dt>
                                        <dd className="text-xs font-black text-emerald-700">{formatNGN(i.given)}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-[9px] font-black uppercase tracking-widest text-slate-400">Spent</dt>
                                        <dd className="text-xs font-black text-rose-700">{formatNGN(i.spent)}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-[9px] font-black uppercase tracking-widest text-slate-400">In hand</dt>
                                        <dd className="text-xs font-black text-[#0b2a5b]">{formatNGN(i.balance)}</dd>
                                    </div>
                                </dl>
                                {(i.rejectedCount > 0 || i.pendingCount > 0 || i.given === 0) && (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {i.rejectedCount > 0 && <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700">{i.rejectedCount} rejected: correct and resubmit</span>}
                                        {i.pendingCount > 0 && <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700">{i.pendingCount} awaiting review</span>}
                                        {i.given === 0 && <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-500">Not paid yet</span>}
                                    </div>
                                )}
                            </Link>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
