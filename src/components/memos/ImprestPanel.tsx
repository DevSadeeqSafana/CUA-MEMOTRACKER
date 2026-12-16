import Link from 'next/link';
import { ArrowRight, HandCoins } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import type { ImprestRecord } from '@/lib/imprest';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Imprest on a memo: a summary of the money given, approved spending, entries awaiting
 * review and the balance in hand, with a link to the imprest page where the Imprest Manager
 * records spending (with evidence) and the Accountant reviews it.
 */
export default function ImprestPanel({ imprest, isHolder, canReview }: { imprest: ImprestRecord; isHolder: boolean; canReview: boolean }) {
    const tiles = [
        { label: 'Amount given', value: formatNGN(imprest.given), box: 'border-slate-200 bg-slate-50', tone: 'text-slate-800', head: 'text-slate-400' },
        { label: 'Spent (approved)', value: formatNGN(imprest.spent), box: 'border-rose-200 bg-rose-50', tone: 'text-rose-700', head: 'text-rose-600' },
        { label: 'Awaiting review', value: formatNGN(imprest.pending), box: 'border-amber-200 bg-amber-50', tone: 'text-amber-700', head: 'text-amber-600' },
        { label: 'Balance in hand', value: formatNGN(imprest.balance), box: 'border-emerald-200 bg-emerald-50', tone: 'text-emerald-700', head: 'text-emerald-600' },
    ];
    const cta = isHolder
        ? (imprest.rejectedCount > 0 ? `Correct ${imprest.rejectedCount} rejected entr${imprest.rejectedCount === 1 ? 'y' : 'ies'}` : 'Record spending')
        : canReview && imprest.pendingCount > 0 ? `Review ${imprest.pendingCount} entr${imprest.pendingCount === 1 ? 'y' : 'ies'}` : 'Open imprest';

    return (
        <section className="bg-white border border-amber-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-amber-100 bg-amber-50/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <HandCoins size={16} />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700">Imprest</p>
                        <p className="text-sm font-black text-[#0b2a5b]">
                            {isHolder ? 'You are the Imprest Manager for this advance' : `Imprest Manager: ${imprest.holderName}`}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <p className="text-[11px] text-slate-500 font-medium">Marked as imprest on {formatDate(imprest.markedAt)}</p>
                    <Link
                        href={`/dashboard/imprest/${imprest.id}`}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors"
                    >
                        {cta} <ArrowRight size={12} />
                    </Link>
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 px-5 py-4">
                {tiles.map(t => (
                    <div key={t.label} className={`rounded-xl border px-3 py-3 min-w-0 ${t.box}`}>
                        <p className={`text-[9px] font-black uppercase tracking-wider ${t.head}`}>{t.label}</p>
                        <p className={`text-xs sm:text-base font-black mt-1 break-all ${t.tone}`}>{t.value}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}
