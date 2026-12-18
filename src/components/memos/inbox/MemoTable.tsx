'use client';

import { ArrowRight, Pencil, Star, Trash2 } from 'lucide-react';
import { memoPreview } from '@/lib/memo-preview';
import { cn } from '@/lib/utils';
import { MemoDate, MemoStatusBadges, ReadStatePill, readStateOf } from './MemoStatusBadges';
import { MemoListProps, memoKey, openOnKey } from './MemoCard';

const th = 'px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400';

/** Large screens: a table with fixed column widths, so a long title can never push the date or actions away */
export default function MemoTable({ memos, isDrafts, isStarred, onToggleStar, onOpen, onDeleteDraft }: MemoListProps) {
    return (
        <div className="hidden lg:block">
            <table className="w-full table-fixed text-left">
                <colgroup>
                    <col className="w-12" />
                    <col className="w-[13rem] xl:w-[15rem]" />
                    <col />
                    <col className="w-[11rem] xl:w-[14rem]" />
                    <col className="w-24" />
                    <col className={isDrafts ? 'w-24' : 'w-16'} />
                </colgroup>
                <thead className="bg-slate-50/70 border-b border-slate-100">
                    <tr>
                        <th className={th}><span className="sr-only">Star</span></th>
                        <th className={th}>From</th>
                        <th className={th}>Subject</th>
                        <th className={th}>Status</th>
                        <th className={cn(th, 'text-right')}>Date</th>
                        <th className={th}><span className="sr-only">Actions</span></th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {memos.map(memo => {
                        const state = readStateOf(memo);
                        const emphasised = state === 'new' || state === 'action';
                        const starred = isStarred(memo);
                        const preview = memo.content ? memoPreview(memo.content) : '';

                        return (
                            <tr
                                key={memoKey(memo)}
                                tabIndex={0}
                                aria-label={`${memo.title}, from ${memo.creator_name}${state === 'new' ? ', new' : ''}`}
                                onClick={() => onOpen(memo)}
                                onKeyDown={e => openOnKey(e, () => onOpen(memo))}
                                className={cn(
                                    'group cursor-pointer align-top transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:bg-blue-50/60',
                                    state === 'new' && 'bg-blue-50/30',
                                    state === 'action' && 'bg-amber-50/30'
                                )}
                            >
                                <td
                                    className={cn(
                                        'pl-3 pr-0 py-3',
                                        state === 'new' && 'shadow-[inset_3px_0_0_#2563eb]',
                                        state === 'action' && 'shadow-[inset_3px_0_0_#f59e0b]'
                                    )}
                                >
                                    <button
                                        type="button"
                                        onClick={e => onToggleStar(e, memo.id)}
                                        aria-label={starred ? 'Unstar' : 'Star'}
                                        aria-pressed={starred}
                                        className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-amber-500"
                                    >
                                        <Star size={16} className={cn(starred ? 'text-amber-500 fill-amber-500' : 'opacity-50 group-hover:opacity-100')} />
                                    </button>
                                </td>

                                <td className="px-3 py-3">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                            aria-hidden
                                            className={cn(
                                                'w-8 h-8 rounded-full flex items-center justify-center font-black text-xs uppercase shrink-0',
                                                emphasised ? 'bg-[#0b2a5b] text-white' : 'bg-slate-100 text-slate-500'
                                            )}
                                        >
                                            {memo.creator_name?.[0] ?? '?'}
                                        </div>
                                        <div className="min-w-0">
                                            <p title={memo.creator_name ?? undefined} className={cn('text-[13px] truncate', emphasised ? 'font-bold text-slate-900' : 'font-medium text-slate-600')}>
                                                {memo.creator_name}
                                            </p>
                                            {memo.department && <p title={memo.department ?? undefined} className="text-[11px] text-slate-400 truncate">{memo.department}</p>}
                                        </div>
                                    </div>
                                </td>

                                <td className="px-3 py-3">
                                    <p
                                        title={memo.title}
                                        className={cn('text-[13px] leading-snug line-clamp-2 break-words', emphasised ? 'font-bold text-[#0b2a5b]' : 'font-medium text-slate-700')}
                                    >
                                        {memo.title || '(No title)'}
                                    </p>
                                    {preview && (
                                        <p className="mt-0.5 text-xs text-slate-400 truncate">
                                            {memo.reference_number && <span className="font-semibold text-slate-400">{memo.reference_number} · </span>}
                                            {preview}
                                        </p>
                                    )}
                                </td>

                                <td className="px-3 py-3">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <ReadStatePill memo={memo} />
                                        <MemoStatusBadges memo={memo} className="contents" />
                                    </div>
                                </td>

                                <td className="px-3 py-3 text-right">
                                    <MemoDate memo={memo} className={cn('text-xs', emphasised ? 'font-bold text-slate-800' : 'text-slate-500')} />
                                </td>

                                <td className="px-3 py-3">
                                    <div className="flex items-center justify-end gap-1.5">
                                        {isDrafts ? (
                                            <>
                                                <button
                                                    type="button"
                                                    title="Continue editing"
                                                    aria-label="Continue editing"
                                                    onClick={e => { e.stopPropagation(); onOpen(memo); }}
                                                    className="w-8 h-8 bg-blue-50 border border-blue-100 hover:bg-blue-600 hover:text-white rounded-lg flex items-center justify-center text-blue-600 transition-colors"
                                                >
                                                    <Pencil size={13} />
                                                </button>
                                                <button
                                                    type="button"
                                                    title="Delete draft"
                                                    aria-label="Delete draft"
                                                    onClick={e => { e.stopPropagation(); onDeleteDraft(memo.id); }}
                                                    className="w-8 h-8 bg-red-50 border border-red-100 hover:bg-red-600 hover:text-white rounded-lg flex items-center justify-center text-red-600 transition-colors"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            </>
                                        ) : (
                                            <span
                                                aria-hidden
                                                className="w-8 h-8 bg-blue-50 border border-blue-100 group-hover:bg-blue-600 group-hover:text-white rounded-lg flex items-center justify-center text-blue-600 transition-colors"
                                            >
                                                <ArrowRight size={14} />
                                            </span>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
