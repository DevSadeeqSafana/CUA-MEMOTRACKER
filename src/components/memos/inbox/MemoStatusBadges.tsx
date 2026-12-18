import { AlertCircle, Check, CheckSquare, Eye, MessageSquare, Paperclip, Wallet } from 'lucide-react';
import { cn, formatDate, formatShortDate } from '@/lib/utils';

export type ReadState = 'new' | 'opened' | 'done' | 'action';

/** One row of the memo list, as built by /dashboard/tasks */
type DateValue = string | Date | null | undefined;

export interface InboxMemo {
    id: number;
    uuid: string;
    title: string;
    folder: string;
    read_state?: ReadState;
    is_unread?: boolean;
    content?: string | null;
    creator_name?: string | null;
    department?: string | null;
    reference_number?: string | null;
    priority?: string | null;
    step_order?: number | null;
    action_type?: 'Approval' | 'Consultation' | null;
    forwarded_by?: string | null;
    is_budget_memo?: number | boolean | null;
    has_reply?: boolean;
    my_decision?: string | null;
    attachment_count?: number | string | null;
    created_at?: DateValue;
    decided_at?: DateValue;
    replied_at?: DateValue;
    forwarded_at?: DateValue;
}

export const readStateOf = (memo: InboxMemo): ReadState => memo.read_state ?? (memo.is_unread ? 'new' : 'done');

/** The date a row is sorted by: when it was decided, replied to, forwarded, or written */
export const memoListDate = (memo: InboxMemo) => memo.decided_at || memo.replied_at || memo.forwarded_at || memo.created_at;

export function MemoDate({ memo, className }: { memo: InboxMemo; className?: string }) {
    const date = memoListDate(memo);
    if (!date) return null;
    return (
        <time
            dateTime={new Date(date).toISOString()}
            title={formatDate(date)}
            suppressHydrationWarning
            className={cn('whitespace-nowrap tabular-nums', className)}
        >
            {formatShortDate(date)}
        </time>
    );
}

const pill = 'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold leading-4 whitespace-nowrap';

/** "New", "Action required", "To acknowledge": what the reader still has to do with this memo */
export function ReadStatePill({ memo }: { memo: InboxMemo }) {
    const state = readStateOf(memo);
    if (state === 'new') {
        return <span className={cn(pill, 'bg-blue-600 text-white')}>New</span>;
    }
    if (state === 'action') {
        return (
            <span className={cn(pill, 'bg-amber-100 text-amber-800 border border-amber-200')}>
                <AlertCircle size={11} /> Action required
            </span>
        );
    }
    if (state === 'opened') {
        return (
            <span className={cn(pill, 'bg-amber-50 text-amber-700 border border-amber-200')} title="You opened this memo but have not acknowledged it yet">
                <Eye size={11} /> To acknowledge
            </span>
        );
    }
    return null;
}

/** Urgent, Budget, approval step, consultation, reply, decision and attachment markers */
export function MemoStatusBadges({ memo, className }: { memo: InboxMemo; className?: string }) {
    return (
        <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
            {memo.priority === 'High' && (
                <span className={cn(pill, 'bg-red-50 text-red-600 border border-red-100 uppercase tracking-wider')}>Urgent</span>
            )}
            {memo.action_type === 'Approval' && (
                <span className={cn(pill, 'bg-blue-50 text-blue-700 border border-blue-100')}>
                    <CheckSquare size={11} /> Decision · step {memo.step_order}
                </span>
            )}
            {memo.action_type === 'Consultation' && (
                <span className={cn(pill, 'bg-purple-50 text-purple-700 border border-purple-100')} title={memo.forwarded_by ? `Forwarded by ${memo.forwarded_by}` : undefined}>
                    <MessageSquare size={11} /> Input requested
                </span>
            )}
            {Boolean(memo.is_budget_memo) && (
                <span className={cn(pill, 'bg-emerald-50 text-emerald-700 border border-emerald-100')}>
                    <Wallet size={11} /> Budget
                </span>
            )}
            {memo.has_reply && (
                <span
                    className={cn(pill, 'bg-sky-50 text-sky-700 border border-sky-100')}
                    title={memo.replied_at ? `Last reply ${formatDate(memo.replied_at)}` : undefined}
                >
                    <MessageSquare size={11} /> Reply
                </span>
            )}
            {memo.my_decision && (
                <span
                    title={memo.decided_at ? `Decided ${formatDate(memo.decided_at)}` : undefined}
                    className={cn(
                        pill,
                        'border',
                        memo.my_decision === 'Approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
                    )}
                >
                    {memo.my_decision === 'Approved' ? <Check size={11} /> : <AlertCircle size={11} />}
                    {memo.my_decision}
                </span>
            )}
            {Number(memo.attachment_count) > 0 && (
                <span
                    className={cn(pill, 'bg-slate-50 text-slate-500 border border-slate-200')}
                    title={`${memo.attachment_count} attachment${Number(memo.attachment_count) !== 1 ? 's' : ''}`}
                >
                    <Paperclip size={11} /> {memo.attachment_count}
                </span>
            )}
        </div>
    );
}
