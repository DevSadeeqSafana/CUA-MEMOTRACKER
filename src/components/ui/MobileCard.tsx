import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Card layout for data tables on phones and tablets. Pair it with the table:
 *   <div className="hidden lg:block overflow-x-auto"><table>…</table></div>
 *   <MobileCardList>…<MobileCard …/>…</MobileCardList>
 * The switch is CSS only (no JS media query), so server and client render the same markup.
 */

export type CardTone = 'default' | 'muted' | 'paid' | 'balance' | 'danger' | 'strong';

const TONES: Record<CardTone, string> = {
    default: 'text-slate-700',
    muted: 'text-slate-400',
    paid: 'text-emerald-700',
    balance: 'text-violet-700',
    danger: 'text-red-600',
    strong: 'text-[#0b2a5b]',
};

export interface CardField {
    label: string;
    value: ReactNode;
    tone?: CardTone;
    /** Take the whole row (long text such as a description or a list of chips) */
    wide?: boolean;
    /** Right-align, for amounts */
    numeric?: boolean;
}

export function MobileCardList({ children, className }: { children: ReactNode; className?: string }) {
    return <ul className={cn('lg:hidden print:hidden space-y-3 bg-slate-100/80 p-3', className)}>{children}</ul>;
}

export interface MobileCardProps {
    /** Main line; wraps (up to 3 lines), never cut to a few characters */
    title: ReactNode;
    /** Makes the title a link */
    href?: string;
    /** Small line above the title, e.g. a reference number */
    eyebrow?: ReactNode;
    /** Line under the title, e.g. who and where */
    subtitle?: ReactNode;
    /** Pill(s) shown at the top right, e.g. a status */
    badge?: ReactNode;
    fields?: CardField[];
    /** Buttons or links, shown under the fields */
    footer?: ReactNode;
    /** Totals / summary card */
    highlight?: boolean;
    className?: string;
}

export function MobileCard({ title, href, eyebrow, subtitle, badge, fields, footer, highlight, className }: MobileCardProps) {
    return (
        <li className={cn('rounded-2xl border border-slate-200 bg-white px-4 py-4 space-y-3 shadow-sm', highlight && 'border-[#0b2a5b]/20 bg-slate-50', className)}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    {eyebrow && <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 break-all">{eyebrow}</p>}
                    {href ? (
                        <Link href={href} className="block text-sm font-bold leading-snug text-[#0b2a5b] hover:underline break-words line-clamp-3">
                            {title}
                        </Link>
                    ) : (
                        <p className={cn('text-sm font-bold leading-snug break-words line-clamp-3', highlight ? 'text-[#0b2a5b] uppercase tracking-wide text-xs' : 'text-[#0b2a5b]')}>
                            {title}
                        </p>
                    )}
                    {subtitle && <div className="mt-0.5 text-[11px] font-medium text-slate-500 break-words">{subtitle}</div>}
                </div>
                {badge && <div className="shrink-0 flex flex-col items-end gap-1">{badge}</div>}
            </div>

            {fields && fields.length > 0 && (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {fields.map((f, i) => (
                        <div key={`${f.label}-${i}`} className={cn('min-w-0', f.wide && 'col-span-2', f.numeric && !f.wide && 'text-right')}>
                            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{f.label}</dt>
                            <dd className={cn('mt-0.5 text-xs font-bold break-words', f.numeric && 'tabular-nums', TONES[f.tone ?? 'default'])}>
                                {f.value}
                            </dd>
                        </div>
                    ))}
                </dl>
            )}

            {footer && <div className="flex flex-wrap items-center gap-2 pt-1">{footer}</div>}
        </li>
    );
}
