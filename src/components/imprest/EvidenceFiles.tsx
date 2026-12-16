'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, ImageIcon, Receipt, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatBytes } from '@/lib/client-upload';
import type { ImprestExpenseFile, ImprestFileKind } from '@/lib/imprest';

const KIND_ORDER: ImprestFileKind[] = ['Proof of payment', 'Item photo', 'Other evidence'];
const KIND_ICON = { 'Proof of payment': Receipt, 'Item photo': ImageIcon, 'Other evidence': FileText } as const;

const isImage = (f: ImprestExpenseFile) => f.type.startsWith('image/');
const isPdf = (f: ImprestExpenseFile) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/**
 * Full-screen viewer for an expense's evidence: pictures and PDFs show inline, other
 * files offer a download. Arrows (or ← →) step through every file on the entry.
 */
function EvidenceViewer({ files, index, onIndex, onClose }: {
    files: ImprestExpenseFile[];
    index: number;
    onIndex: (i: number) => void;
    onClose: () => void;
}) {
    const file = files[index];
    const many = files.length > 1;
    const go = useCallback((step: number) => onIndex((index + step + files.length) % files.length), [index, files.length, onIndex]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
            else if (many && e.key === 'ArrowRight') go(1);
            else if (many && e.key === 'ArrowLeft') go(-1);
        };
        window.addEventListener('keydown', onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
    }, [go, many, onClose]);

    const Icon = KIND_ICON[file.kind] ?? FileText;

    return createPortal(
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-label={`Evidence: ${file.name}`}
            onClick={onClose}
        >
            <div className="modal-panel h-full max-h-[92vh] flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
                    <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400">
                            <Icon size={11} /> {file.kind}{many ? ` · ${index + 1} of ${files.length}` : ''}
                        </p>
                        <p className="text-sm font-bold text-slate-800 truncate" title={file.name}>
                            {file.name} <span className="font-semibold text-slate-400 text-xs">({formatBytes(file.size)})</span>
                        </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                        <a href={file.url} download={file.name} title="Download" className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors">
                            <Download size={16} />
                        </a>
                        <a href={file.url} target="_blank" rel="noreferrer" title="Open in a new tab" className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors">
                            <ExternalLink size={16} />
                        </a>
                        <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors">
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="relative flex-1 min-h-0 bg-slate-100 flex items-center justify-center">
                    {isImage(file) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={file.url} alt={file.name} className="max-w-full max-h-full object-contain" />
                    ) : isPdf(file) ? (
                        <iframe src={file.url} title={file.name} className="w-full h-full bg-white" />
                    ) : (
                        <div className="text-center px-6">
                            <FileText size={40} className="mx-auto text-slate-300" />
                            <p className="mt-3 text-sm font-bold text-slate-700">This file can&apos;t be previewed here.</p>
                            <p className="text-xs text-slate-500 mt-1">Download it to open it on your computer.</p>
                            <a href={file.url} download={file.name} className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b2a5b] hover:bg-[#082352] text-white text-[10px] font-black uppercase tracking-widest">
                                <Download size={13} /> Download
                            </a>
                        </div>
                    )}

                    {many && (
                        <>
                            <button type="button" onClick={() => go(-1)} aria-label="Previous file" className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 shadow-md text-slate-700 hover:bg-white">
                                <ChevronLeft size={20} />
                            </button>
                            <button type="button" onClick={() => go(1)} aria-label="Next file" className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 shadow-md text-slate-700 hover:bg-white">
                                <ChevronRight size={20} />
                            </button>
                        </>
                    )}
                </div>

                {/* Thumbnails strip */}
                {many && (
                    <div className="flex gap-2 overflow-x-auto px-4 py-3 border-t border-slate-200 bg-white">
                        {files.map((f, i) => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => onIndex(i)}
                                title={`${f.kind}: ${f.name}`}
                                className={cn(
                                    'shrink-0 w-14 h-14 rounded-lg overflow-hidden border bg-slate-100 flex items-center justify-center transition',
                                    i === index ? 'border-[#1a5aa6] ring-2 ring-[#1a5aa6]/30' : 'border-slate-200 opacity-70 hover:opacity-100'
                                )}
                            >
                                {isImage(f)
                                    // eslint-disable-next-line @next/next/no-img-element
                                    ? <img src={f.url} alt="" className="w-full h-full object-cover" />
                                    : <FileText size={18} className="text-slate-400" />}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}

/** Evidence attached to an imprest expense, grouped by kind. Clicking a file opens it in a viewer. */
export default function EvidenceFiles({ files, className }: { files: ImprestExpenseFile[]; className?: string }) {
    const [viewing, setViewing] = useState<number | null>(null);

    if (files.length === 0) {
        return <p className={cn('text-[11px] font-medium text-slate-400 italic', className)}>No evidence attached.</p>;
    }

    // One ordered list (by kind) so the viewer steps through files in the order shown
    const ordered = KIND_ORDER.flatMap(kind => files.filter(f => f.kind === kind));
    const open = (f: ImprestExpenseFile) => setViewing(ordered.indexOf(f));

    return (
        <div className={cn('space-y-2', className)}>
            {KIND_ORDER.map(kind => {
                const list = ordered.filter(f => f.kind === kind);
                if (list.length === 0) return null;
                const Icon = KIND_ICON[kind];
                return (
                    <div key={kind}>
                        <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
                            <Icon size={11} /> {kind} ({list.length})
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {list.map(f => isImage(f) ? (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => open(f)}
                                    title={`${f.name} (${formatBytes(f.size)}): view`}
                                    className="block w-20 h-20 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-[#1a5aa6]/40 transition"
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={f.url} alt={f.name} loading="lazy" className="w-full h-full object-cover" />
                                </button>
                            ) : (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => open(f)}
                                    title={`${f.name}: view`}
                                    className="flex items-center gap-2 max-w-[14rem] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#1a5aa6]/40 hover:bg-blue-50/40 transition text-left"
                                >
                                    <FileText size={14} className="text-slate-400 shrink-0" />
                                    <span className="min-w-0">
                                        <span className="block text-[11px] font-bold text-slate-700 truncate">{f.name}</span>
                                        <span className="block text-[9px] font-semibold text-slate-400 uppercase">{formatBytes(f.size)}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                );
            })}

            {viewing !== null && ordered[viewing] && (
                <EvidenceViewer files={ordered} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
            )}
        </div>
    );
}
