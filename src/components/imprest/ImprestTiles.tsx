import { cn } from '@/lib/utils';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Given / spent (approved) / awaiting review / balance in hand, plus an optional extra tile. */
export default function ImprestTiles({
    given, spent, pending, balance, extra,
}: {
    given: number; spent: number; pending: number; balance: number;
    extra?: { label: string; value: string };
}) {
    const tiles = [
        { label: 'Amount given', value: formatNGN(given), tone: 'text-emerald-700' },
        { label: 'Spent (approved)', value: formatNGN(spent), tone: 'text-rose-700' },
        { label: 'Awaiting review', value: formatNGN(pending), tone: pending > 0 ? 'text-amber-600' : 'text-slate-400' },
        { label: 'Balance in hand', value: formatNGN(balance), tone: 'text-[#0b2a5b]' },
        ...(extra ? [{ ...extra, tone: 'text-[#0b2a5b]' }] : []),
    ];
    return (
        <div className={cn('grid grid-cols-2 gap-3', extra ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
            {tiles.map(t => (
                <div key={t.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">{t.label}</p>
                    <p className={cn('mt-1 text-lg md:text-xl font-black tracking-tight truncate', t.tone)}>{t.value}</p>
                </div>
            ))}
        </div>
    );
}
