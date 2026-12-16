'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Maximize2, Minimize2, Minus, PenSquare, X } from 'lucide-react';
import ConfirmationModal from '@/components/ui/ConfirmationModal';
import { cn } from '@/lib/utils';

interface ComposeModalProps {
    title?: string;
    /** Receives callbacks the form uses: report unsaved changes, and close after sending. */
    children: (api: { onDirtyChange: (dirty: boolean) => void; onDone: () => void }) => ReactNode;
}

/**
 * The Compose window: a large dialog over the current page (like Gmail's "New Message").
 * It can be minimised to a bar at the bottom of the screen, or widened to fill the screen.
 * Closing goes back to the page underneath; unsaved changes are confirmed first.
 */
export default function ComposeModal({ title = 'New Memo', children }: ComposeModalProps) {
    const router = useRouter();
    const [minimised, setMinimised] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const [confirmClose, setConfirmClose] = useState(false);
    const [dirty, setDirty] = useState(false);
    const closedRef = useRef(false);
    const panelRef = useRef<HTMLDivElement>(null);

    const close = useCallback(() => {
        if (closedRef.current) return;
        closedRef.current = true;
        router.back();
    }, [router]);

    const requestClose = useCallback(() => {
        if (dirty) setConfirmClose(true);
        else close();
    }, [close, dirty]);

    const onDirtyChange = useCallback((d: boolean) => setDirty(d), []);
    // After a send / save the form navigates to the memo; nothing left to confirm
    const onDone = useCallback(() => setDirty(false), []);

    // Esc closes (unless a dropdown or another dialog handled it first)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented || confirmClose || minimised) return;
            requestClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [requestClose, confirmClose, minimised]);

    // Keep the page underneath still while the window is open
    useEffect(() => {
        if (minimised) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, [minimised]);

    // Move focus into the window when it opens or is restored
    useEffect(() => {
        if (!minimised) panelRef.current?.focus();
    }, [minimised]);

    // Warn before leaving the site with unsaved changes
    useEffect(() => {
        if (!dirty) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [dirty]);

    const iconBtn = 'w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:bg-white/15 hover:text-white transition-colors';

    return (
        <>
            {!minimised && (
                <div
                    className="fixed inset-0 z-[70] bg-[#0b2a5b]/35 backdrop-blur-md animate-in fade-in duration-200"
                    onClick={requestClose}
                    aria-hidden="true"
                />
            )}

            <div
                ref={panelRef}
                role="dialog"
                aria-modal={!minimised}
                aria-label={title}
                tabIndex={-1}
                className={cn(
                    'fixed z-[71] bg-white flex flex-col outline-none overflow-hidden ring-1 ring-slate-900/10',
                    minimised
                        ? 'bottom-0 right-4 sm:right-8 w-[min(22rem,calc(100vw-2rem))] rounded-t-2xl shadow-[0_-8px_30px_-8px_rgba(11,42,91,0.35)]'
                        : fullscreen
                            ? 'inset-2 sm:inset-3 rounded-2xl shadow-[0_30px_80px_-20px_rgba(11,42,91,0.55)] animate-in fade-in zoom-in-[0.98] duration-200'
                            : 'inset-x-2 top-3 bottom-3 sm:inset-x-6 sm:top-6 sm:bottom-6 lg:left-1/2 lg:right-auto lg:-translate-x-1/2 lg:w-[min(96rem,calc(100vw-4rem))] rounded-2xl shadow-[0_30px_80px_-20px_rgba(11,42,91,0.55)] animate-in fade-in zoom-in-[0.98] duration-200'
                )}
            >
                {/* Title bar */}
                <div
                    className={cn(
                        'flex items-center gap-1 pl-5 pr-2.5 h-14 shrink-0 bg-gradient-to-r from-[#0b2a5b] to-[#123a78] text-white border-b-2 border-[#e3ac3a]/80',
                        minimised && 'cursor-pointer h-12 hover:from-[#123a78]'
                    )}
                    onClick={minimised ? () => setMinimised(false) : undefined}
                >
                    <span className="w-7 h-7 rounded-full bg-white/10 ring-1 ring-[#e3ac3a]/60 flex items-center justify-center shrink-0 mr-2">
                        <PenSquare size={13} className="text-[#f3c86a]" />
                    </span>
                    <h2 className="text-[15px] font-semibold tracking-tight truncate flex-1">{title}</h2>
                    <button
                        type="button"
                        className={iconBtn}
                        onClick={e => { e.stopPropagation(); setMinimised(m => !m); }}
                        aria-label={minimised ? 'Restore' : 'Minimise'}
                        title={minimised ? 'Restore' : 'Minimise'}
                    >
                        <Minus size={16} />
                    </button>
                    {!minimised && (
                        <button
                            type="button"
                            className={iconBtn}
                            onClick={() => setFullscreen(f => !f)}
                            aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
                            title={fullscreen ? 'Exit full screen' : 'Full screen'}
                        >
                            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                        </button>
                    )}
                    <button
                        type="button"
                        className={iconBtn}
                        onClick={e => { e.stopPropagation(); requestClose(); }}
                        aria-label="Close"
                        title="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* The form stays mounted while minimised, so nothing typed is lost */}
                <div className={cn('flex-1 min-h-0', minimised && 'hidden')}>
                    {children({ onDirtyChange, onDone })}
                </div>
            </div>

            <ConfirmationModal
                isOpen={confirmClose}
                onClose={() => setConfirmClose(false)}
                onConfirm={() => { setConfirmClose(false); setDirty(false); close(); }}
                title="Discard this memo?"
                description="You have unsaved changes. Close the window and lose them, or keep writing. To keep a copy, use Save draft."
                confirmText="Discard"
                cancelText="Keep writing"
                variant="warning"
            />
        </>
    );
}
