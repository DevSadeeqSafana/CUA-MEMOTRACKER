'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** Pop-up for report breakdowns. Esc or the backdrop closes it. Render it only once opened. */
export default function ReportModal({
    title,
    subtitle,
    onClose,
    actions,
    children,
}: {
    title: string;
    subtitle?: string;
    onClose: () => void;
    actions?: React.ReactNode;
    children: React.ReactNode;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prev;
        };
    }, [onClose]);

    // Only ever opened by a click, so this renders in the browser (document exists)
    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200" role="dialog" aria-modal="true" aria-label={title}>
            <div className="fixed inset-0 bg-[#0b2a5b]/40 backdrop-blur-sm" onClick={onClose} />
            <div className="relative bg-white w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 md:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h3 className="text-lg font-medium text-[#0b2a5b] font-display tracking-tight break-words">{title}</h3>
                        {subtitle && <p className="text-[11px] text-slate-500 font-medium mt-0.5">{subtitle}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {actions}
                        <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
                            <X size={18} />
                        </button>
                    </div>
                </div>
                <div className="overflow-y-auto">{children}</div>
            </div>
        </div>,
        document.body
    );
}
