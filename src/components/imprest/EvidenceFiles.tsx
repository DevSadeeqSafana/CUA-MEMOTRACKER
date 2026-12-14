'use client';

import { FileText, ImageIcon, Receipt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatBytes } from '@/lib/client-upload';
import type { ImprestExpenseFile, ImprestFileKind } from '@/lib/imprest';

const KIND_ORDER: ImprestFileKind[] = ['Proof of payment', 'Item photo', 'Other evidence'];
const KIND_ICON = { 'Proof of payment': Receipt, 'Item photo': ImageIcon, 'Other evidence': FileText } as const;

/** Evidence attached to an imprest expense, grouped by kind. Pictures show as thumbnails. */
export default function EvidenceFiles({ files, className }: { files: ImprestExpenseFile[]; className?: string }) {
    if (files.length === 0) {
        return <p className={cn('text-[11px] font-medium text-slate-400 italic', className)}>No evidence attached.</p>;
    }
    return (
        <div className={cn('space-y-2', className)}>
            {KIND_ORDER.map(kind => {
                const list = files.filter(f => f.kind === kind);
                if (list.length === 0) return null;
                const Icon = KIND_ICON[kind];
                return (
                    <div key={kind}>
                        <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
                            <Icon size={11} /> {kind} ({list.length})
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {list.map(f => f.type.startsWith('image/') ? (
                                <a
                                    key={f.id}
                                    href={f.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={`${f.name} (${formatBytes(f.size)}): open full size`}
                                    className="block w-20 h-20 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-[#1a5aa6]/40 transition"
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={f.url} alt={f.name} loading="lazy" className="w-full h-full object-cover" />
                                </a>
                            ) : (
                                <a
                                    key={f.id}
                                    href={f.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={f.name}
                                    className="flex items-center gap-2 max-w-[14rem] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#1a5aa6]/40 hover:bg-blue-50/40 transition"
                                >
                                    <FileText size={14} className="text-slate-400 shrink-0" />
                                    <span className="min-w-0">
                                        <span className="block text-[11px] font-bold text-slate-700 truncate">{f.name}</span>
                                        <span className="block text-[9px] font-semibold text-slate-400 uppercase">{formatBytes(f.size)}</span>
                                    </span>
                                </a>
                            ))}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
