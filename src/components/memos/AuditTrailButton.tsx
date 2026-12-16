'use client';

import ModalPortal from '@/components/ui/ModalPortal';
import { useEffect, useMemo, useState } from 'react';
import {
    CheckCircle2, XCircle, FilePlus, Send, Landmark, Pencil, Paperclip,
    History, X, Forward, Reply, Shuffle, Download, Clock, ArrowRight, MessageSquareQuote, Route, BellRing,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import CommentContent from '@/components/memos/CommentContent';
import type { AuditEvent, AuditEventType } from '@/lib/audit-trail';

const ICONS: Record<AuditEventType, typeof CheckCircle2> = {
    creation: FilePlus,
    approval: CheckCircle2,
    acknowledgment: CheckCircle2,
    rejection: XCircle,
    distribution: Send,
    routing: Shuffle,
    consultation: Forward,
    reply: Reply,
    finance: Landmark,
    revision: Pencil,
    attachment: Paperclip,
    download: Download,
    reminder: BellRing,
};

type Filter = 'all' | 'remarks' | 'decisions' | 'routing' | 'files';
const FILTERS: { id: Filter; label: string; test: (e: AuditEvent) => boolean }[] = [
    { id: 'all', label: 'Everything', test: () => true },
    { id: 'remarks', label: 'What was said', test: e => Boolean(e.remark) },
    { id: 'decisions', label: 'Decisions', test: e => ['approval', 'rejection', 'acknowledgment', 'finance'].includes(e.type) },
    { id: 'routing', label: 'Movement', test: e => ['creation', 'routing', 'consultation', 'reply', 'distribution', 'reminder'].includes(e.type) || e.id === 'finance-routed' },
    { id: 'files', label: 'Files & edits', test: e => ['attachment', 'download', 'revision'].includes(e.type) },
];

// Colour of an event's marker
function tone(e: AuditEvent) {
    if (e.status === 'failed') return 'bg-rose-500 text-white ring-rose-100';
    if (e.status === 'pending') return 'bg-amber-100 text-amber-700 ring-amber-50';
    if (e.type === 'consultation' || e.type === 'reply' || e.type === 'routing') return 'bg-blue-600 text-white ring-blue-100';
    if (e.type === 'finance') return 'bg-violet-600 text-white ring-violet-100';
    if (e.type === 'reminder') return 'bg-amber-500 text-white ring-amber-100';
    if (e.type === 'download' || e.type === 'attachment' || e.type === 'revision') return 'bg-slate-500 text-white ring-slate-100';
    return 'bg-emerald-500 text-white ring-emerald-100';
}

const initials = (name?: string | null) =>
    (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();

const dayLabel = (iso: string) =>
    new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const timeLabel = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

interface RouteStop { key: string; name: string; role: string; when: string | null; state: 'done' | 'pending' | 'failed'; side?: boolean }

/** The people the memo travelled through, in order (creator, reviewers, people asked for input, Accountant, recipients). */
function routeStops(events: AuditEvent[]): RouteStop[] {
    const stops: RouteStop[] = [];
    for (const e of events) {
        const state = e.status === 'failed' ? 'failed' : e.status === 'pending' ? 'pending' : 'done';
        if (e.type === 'creation') stops.push({ key: e.id, name: e.user || 'Creator', role: 'Created the memo', when: e.timestamp, state });
        else if ((e.type === 'approval' || e.type === 'rejection') && e.id.startsWith('app-')) {
            const level = /Level (\d+)/.exec(e.title)?.[1];
            stops.push({
                key: e.id, name: e.user || 'Reviewer', when: e.timestamp, state,
                role: `Level ${level} review · ${state === 'pending' ? 'awaiting decision' : state === 'failed' ? 'rejected' : 'approved'}`,
            });
        } else if (e.type === 'consultation' && e.title.startsWith('Forwarded') && e.to?.[0]) {
            stops.push({ key: e.id, name: e.to[0], role: `Asked for input by ${e.user}`, when: e.timestamp, state, side: true });
        } else if (e.id === 'finance-routed' && e.to?.[0]) {
            stops.push({ key: e.id, name: e.to[0], role: 'Accountant · payment processing', when: e.timestamp, state });
        } else if (e.type === 'distribution') {
            const n = e.to?.length ?? 0;
            stops.push({ key: e.id, name: n ? `${n} recipient${n === 1 ? '' : 's'}` : 'All recipients', role: 'Distributed', when: e.timestamp, state });
        }
    }
    return stops;
}

function PeopleChips({ names }: { names: string[] }) {
    const shown = names.slice(0, 4);
    return (
        <span className="inline-flex flex-wrap items-center gap-1">
            {shown.map(n => (
                <span key={n} className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700">{n}</span>
            ))}
            {names.length > shown.length && (
                <span title={names.slice(shown.length).join(', ')} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    +{names.length - shown.length} more
                </span>
            )}
        </span>
    );
}

/** "Audit Trail" button; opens the memo's route and complete history in a modal. */
export default function AuditTrailButton({ events, referenceNumber }: { events: AuditEvent[]; referenceNumber?: string | null }) {
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState<Filter>('all');

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('keydown', onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
    }, [open]);

    const stops = useMemo(() => routeStops(events), [events]);
    const remarks = events.filter(e => e.remark).length;
    const people = new Set(events.map(e => e.user).filter(Boolean)).size;

    // Visible events grouped by day; pending steps (no time yet) go in their own group at the end
    const groups = useMemo(() => {
        const test = FILTERS.find(f => f.id === filter)!.test;
        const out: { label: string; items: AuditEvent[] }[] = [];
        for (const e of events.filter(test)) {
            const label = e.timestamp ? dayLabel(e.timestamp) : 'Still to happen';
            const last = out[out.length - 1];
            if (last?.label === label) last.items.push(e);
            else out.push({ label, items: [e] });
        }
        return out;
    }, [events, filter]);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0b2a5b] shadow-sm transition-colors hover:bg-slate-50"
            >
                <History size={13} />
                Audit Trail
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">{events.length}</span>
            </button>

            {open && (
                <ModalPortal>
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-[2.5vw] backdrop-blur-sm md:p-4" onClick={() => setOpen(false)}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="audit-trail-title"
                        className="modal-panel flex max-h-[92vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#0b2a5b] to-[#0f172a] px-5 py-4 text-white">
                            <div className="min-w-0">
                                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-300">
                                    <History size={12} /> Audit Trail
                                </p>
                                <h3 id="audit-trail-title" className="font-display text-lg font-medium tracking-tight">How this memo moved</h3>
                                <p className="break-all text-[11px] font-medium text-slate-300">
                                    {referenceNumber ? `${referenceNumber} · ` : ''}{events.length} event{events.length === 1 ? '' : 's'} · {people} {people === 1 ? 'person' : 'people'} · {remarks} remark{remarks === 1 ? '' : 's'}
                                </p>
                            </div>
                            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="shrink-0 rounded-lg bg-white/10 p-1.5 text-white transition-colors hover:bg-white/20">
                                <X size={16} />
                            </button>
                        </div>

                        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[19rem_minmax(0,1fr)] lg:overflow-hidden">
                            {/* ── Route: who the memo passed through ── */}
                            <aside className="border-b border-slate-200 bg-slate-50/80 px-5 py-5 lg:overflow-y-auto lg:border-b-0 lg:border-r">
                                <h4 className="mb-4 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                    <Route size={12} /> Route taken
                                </h4>
                                {stops.length === 0 ? (
                                    <p className="text-[11px] text-slate-400">No routing recorded yet.</p>
                                ) : (
                                    <ol className="relative">
                                        {stops.map((s, i) => (
                                            <li key={s.key} className={cn('relative flex gap-3 pb-5 last:pb-0', s.side && 'pl-5')}>
                                                {i < stops.length - 1 && (
                                                    <span aria-hidden className={cn('absolute top-7 bottom-0 w-0.5', s.side ? 'left-[31px]' : 'left-[11px]', s.state === 'pending' ? 'bg-amber-200' : 'bg-slate-200')} />
                                                )}
                                                <span className={cn(
                                                    'z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-4',
                                                    s.state === 'failed' ? 'bg-rose-500 text-white ring-rose-50'
                                                        : s.state === 'pending' ? 'bg-amber-100 text-amber-700 ring-amber-50'
                                                        : s.side ? 'bg-blue-600 text-white ring-blue-50' : 'bg-emerald-500 text-white ring-emerald-50'
                                                )}>
                                                    {s.state === 'failed' ? <XCircle size={12} /> : s.state === 'pending' ? <Clock size={12} /> : s.side ? <Forward size={11} /> : <CheckCircle2 size={12} />}
                                                </span>
                                                <div className="min-w-0 -mt-0.5">
                                                    <p className="break-words text-xs font-black text-slate-800">{s.name}</p>
                                                    <p className="text-[10px] font-semibold text-slate-500">{s.role}</p>
                                                    {s.when && <p className="text-[10px] font-medium text-slate-400">{shortDate(s.when)} · {timeLabel(s.when)}</p>}
                                                </div>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </aside>

                            {/* ── Timeline: everything that happened, with what was said ── */}
                            <div className="flex min-h-0 flex-col">
                                {/* Filter tabs: fixed height (never squeezed by the timeline), scroll sideways on small screens */}
                                <div role="tablist" aria-label="Filter events" className="flex shrink-0 items-end gap-1 overflow-x-auto border-b border-slate-200 bg-white px-5">
                                    {FILTERS.map(f => {
                                        const count = events.filter(f.test).length;
                                        const active = filter === f.id;
                                        return (
                                            <button
                                                key={f.id}
                                                type="button"
                                                role="tab"
                                                aria-selected={active}
                                                onClick={() => setFilter(f.id)}
                                                className={cn(
                                                    '-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-bold transition-colors',
                                                    active
                                                        ? 'border-[#0b2a5b] text-[#0b2a5b]'
                                                        : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                                                )}
                                            >
                                                {f.label}
                                                <span className={cn(
                                                    'min-w-[1.25rem] rounded-full px-1.5 py-0.5 text-center text-[10px] font-black leading-none',
                                                    active ? 'bg-[#0b2a5b] text-white' : count === 0 ? 'bg-slate-50 text-slate-300' : 'bg-slate-100 text-slate-500'
                                                )}>
                                                    {count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="min-h-0 flex-1 px-5 py-5 lg:overflow-y-auto">
                                    {groups.length === 0 ? (
                                        <p className="py-10 text-center text-xs font-medium text-slate-400">Nothing of this kind has happened on this memo.</p>
                                    ) : groups.map(g => (
                                        <section key={g.label} className="mb-6 last:mb-0">
                                            <h5 className="sticky top-0 z-20 mb-3 -mx-1 bg-white/95 px-1 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400 backdrop-blur">
                                                {g.label}
                                            </h5>
                                            <ol>
                                                {g.items.map(e => {
                                                    const Icon = e.status === 'pending' ? Clock : ICONS[e.type] ?? CheckCircle2;
                                                    const actorFirst = Boolean(e.user && e.summary && /^[a-z]/.test(e.summary));
                                                    return (
                                                        <li key={e.id} className="group relative flex gap-3 pb-5 last:pb-0">
                                                            <span aria-hidden className="absolute bottom-0 left-[15px] top-9 w-0.5 bg-slate-100 group-last:hidden" />
                                                            <span className={cn('z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4', tone(e))}>
                                                                <Icon size={14} />
                                                            </span>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                                                    <p className="text-xs text-slate-700">
                                                                        {e.summary ? (
                                                                            actorFirst
                                                                                ? <><span className="font-black text-slate-900">{e.user}</span> <span className="font-medium">{e.summary}</span></>
                                                                                : <span className="font-bold text-slate-900">{e.summary}</span>
                                                                        ) : (
                                                                            <span className="font-medium">{e.description}</span>
                                                                        )}
                                                                    </p>
                                                                    <span className="shrink-0 text-[10px] font-bold text-slate-400">
                                                                        {e.timestamp ? timeLabel(e.timestamp) : 'Pending'}
                                                                    </span>
                                                                </div>
                                                                <p className={cn(
                                                                    'mt-0.5 text-[9px] font-black uppercase tracking-widest',
                                                                    e.status === 'failed' ? 'text-rose-600' : e.status === 'pending' ? 'text-amber-600' : 'text-slate-400'
                                                                )}>
                                                                    {e.title}
                                                                </p>

                                                                {e.to && e.to.length > 0 && (
                                                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400">
                                                                            <ArrowRight size={11} /> To
                                                                        </span>
                                                                        <PeopleChips names={e.to} />
                                                                    </div>
                                                                )}

                                                                {e.detail && (
                                                                    <p className="mt-1.5 break-words text-[11px] font-semibold text-slate-500">{e.detail}</p>
                                                                )}

                                                                {e.remark && (
                                                                    <div className={cn(
                                                                        'mt-2.5 flex gap-2.5 rounded-xl rounded-tl-sm border px-3.5 py-2.5',
                                                                        e.status === 'failed' ? 'border-rose-200 bg-rose-50/70' : 'border-slate-200 bg-slate-50'
                                                                    )}>
                                                                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0b2a5b] text-[9px] font-black text-white" title={e.user || ''}>
                                                                            {initials(e.user)}
                                                                        </span>
                                                                        <div className="min-w-0 flex-1">
                                                                            <p className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-slate-400">
                                                                                <MessageSquareQuote size={11} /> {e.user ? `${e.user} wrote` : 'Remark'}
                                                                            </p>
                                                                            <CommentContent value={e.remark} className="mt-0.5 break-words text-xs font-medium text-slate-700" />
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </li>
                                                    );
                                                })}
                                            </ol>
                                        </section>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                </ModalPortal>
            )}
        </>
    );
}
