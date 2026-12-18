'use client';

import { Pencil, Star, Trash2 } from 'lucide-react';
import { memoPreview } from '@/lib/memo-preview';
import { cn } from '@/lib/utils';
import { InboxMemo, MemoDate, MemoStatusBadges, ReadStatePill, readStateOf } from './MemoStatusBadges';

export interface MemoListProps {
    memos: InboxMemo[];
    isDrafts: boolean;
    isStarred: (memo: InboxMemo) => boolean;
    onToggleStar: (e: React.MouseEvent, id: number) => void;
    onOpen: (memo: InboxMemo) => void;
    onDeleteDraft: (id: number) => void;
}

export const memoKey = (memo: InboxMemo) => `${memo.folder}-${memo.id}-${memo.step_order ?? ''}`;

/** Opens the memo on Enter / Space, like a link */
export const openOnKey = (e: React.KeyboardEvent, open: () => void) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
    }
};

/** Phones and tablets: one card per memo, nothing squeezed */
export default function MemoCardList({ memos, isDrafts, isStarred, onToggleStar, onOpen, onDeleteDraft }: MemoListProps) {
    return (
        <ul className="lg:hidden space-y-3 bg-slate-100/80 p-3">
            {memos.map(memo => {
                const state = readStateOf(memo);
                const emphasised = state === 'new' || state === 'action';
                const starred = isStarred(memo);
                const preview = memo.content ? memoPreview(memo.content, 160) : '';

                return (
                    <li
                        key={memoKey(memo)}
                        role="link"
                        tabIndex={0}
                        aria-label={`${memo.title}, from ${memo.creator_name}${state === 'new' ? ', new' : ''}`}
                        onClick={() => onOpen(memo)}
                        onKeyDown={e => openOnKey(e, () => onOpen(memo))}
                        className={cn(
                            'relative cursor-pointer overflow-hidden rounded-2xl border bg-white px-4 py-3.5 shadow-sm transition-colors active:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                            state === 'new' && 'border-blue-200 bg-[#f5f9ff] shadow-blue-900/5',
                            state === 'action' && 'border-amber-200 bg-[#fffbf2]',
                            (state === 'opened' || state === 'done') && 'border-slate-200'
                        )}
                    >
                        {/* Accent bar: blue = new, amber = needs your action */}
                        {emphasised && (
                            <span
                                aria-hidden
                                className={cn('absolute left-0 inset-y-0 w-1', state === 'new' ? 'bg-blue-600' : 'bg-amber-500')}
                            />
                        )}

                        {/* Sender, date, star */}
                        <div className="flex items-center gap-2.5">
                            <div
                                aria-hidden
                                className={cn(
                                    'w-8 h-8 rounded-full flex items-center justify-center font-black text-xs uppercase shrink-0',
                                    emphasised ? 'bg-[#0b2a5b] text-white' : 'bg-slate-100 text-slate-500'
                                )}
                            >
                                {memo.creator_name?.[0] ?? '?'}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className={cn('text-[13px] truncate', emphasised ? 'font-bold text-slate-900' : 'font-semibold text-slate-600')}>
                                    {memo.creator_name}
                                </p>
                                {memo.department && <p className="text-[11px] text-slate-400 truncate">{memo.department}</p>}
                            </div>
                            <div className="shrink-0 flex items-center gap-1">
                                {state === 'new' && <span aria-hidden className="w-2 h-2 rounded-full bg-blue-600" />}
                                <MemoDate memo={memo} className={cn('text-[11px]', emphasised ? 'font-bold text-blue-700' : 'font-medium text-slate-400')} />
                                <button
                                    type="button"
                                    onClick={e => onToggleStar(e, memo.id)}
                                    aria-label={starred ? 'Unstar' : 'Star'}
                                    aria-pressed={starred}
                                    className="-mr-2 w-10 h-10 flex items-center justify-center rounded-full text-slate-300 hover:text-amber-500"
                                >
                                    <Star size={17} className={cn(starred && 'text-amber-500 fill-amber-500')} />
                                </button>
                            </div>
                        </div>

                        {/* Title: wraps over two lines instead of being cut to a few letters */}
                        <h3
                            title={memo.title}
                            className={cn(
                                'mt-1.5 text-[15px] leading-snug break-words line-clamp-2',
                                emphasised ? 'font-bold text-[#0b2a5b]' : 'font-semibold text-slate-700'
                            )}
                        >
                            {memo.title || '(No title)'}
                        </h3>

                        {preview && (
                            <p className={cn('mt-1 text-[13px] leading-snug line-clamp-2 break-words', emphasised ? 'text-slate-600' : 'text-slate-400')}>
                                {preview}
                            </p>
                        )}

                        {/* What you still have to do, then tags */}
                        <div className="mt-2.5 flex items-end justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <ReadStatePill memo={memo} />
                                <MemoStatusBadges memo={memo} className="contents" />
                            </div>
                            {isDrafts ? (
                                <div className="shrink-0 flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        aria-label="Continue editing"
                                        onClick={e => { e.stopPropagation(); onOpen(memo); }}
                                        className="w-10 h-10 bg-blue-50 border border-blue-100 rounded-xl flex items-center justify-center text-blue-600 active:bg-blue-600 active:text-white"
                                    >
                                        <Pencil size={15} />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Delete draft"
                                        onClick={e => { e.stopPropagation(); onDeleteDraft(memo.id); }}
                                        className="w-10 h-10 bg-red-50 border border-red-100 rounded-xl flex items-center justify-center text-red-600 active:bg-red-600 active:text-white"
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            ) : (
                                memo.reference_number && (
                                    <span className="shrink-0 max-w-[45%] truncate text-[10px] font-semibold text-slate-400">{memo.reference_number}</span>
                                )
                            )}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
