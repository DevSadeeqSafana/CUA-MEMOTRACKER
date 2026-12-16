'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    Star,
    Inbox,
    Send,
    FileText,
    AlertCircle,
    Search,
    Paperclip,
    Wallet,
    Clock,
    ArrowRight,
    ChevronRight,
    CheckCircle2,
    Trash2,
    ShieldCheck,
    Tag,
    ChevronLeft,
    Check,
    MessageSquare,
    Sparkles,
    Filter,
    CheckSquare,
    Pencil,
    Landmark
} from 'lucide-react';
import { memoPreview } from '@/lib/memo-preview';
import { saveMemoList } from '@/lib/memo-pager';
import { cn, formatDate } from '@/lib/utils';
import { deleteDraftMemo } from '@/lib/actions';
import toast from 'react-hot-toast';
import ConfirmationModal from '@/components/ui/ConfirmationModal';

const FOLDER_TITLES: Record<string, string> = {
    inbox: 'Inbox',
    important: 'Important',
    actions: 'Action Queue',
    decided: 'My Decisions',
    sent: 'Sent Memos',
    drafts: 'Drafts',
};

interface MemoInboxContainerProps {
    memos: any[];
    initialFolder?: string;
    isAccountant?: boolean;
}

export default function MemoInboxContainer({ memos, initialFolder = 'inbox', isAccountant = false }: MemoInboxContainerProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    
    // Synced search parameter folder or fallback
    const folder = searchParams.get('folder') || initialFolder;
    const [deleteDraftId, setDeleteDraftId] = useState<number | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [tab, setTab] = useState<'all' | 'primary' | 'budget' | 'actions' | 'policy' | 'accountant'>('all');
    const [search, setSearch] = useState('');
    const [starredIds, setStarredIds] = useState<Set<number>>(new Set());

    // Toggle local visual star state
    const toggleStar = (e: React.MouseEvent, id: number) => {
        e.preventDefault();
        e.stopPropagation();
        setStarredIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const handleDeleteDraft = async () => {
        if (!deleteDraftId) return;

        setIsDeleting(true);
        try {
            const res = await deleteDraftMemo(deleteDraftId);
            if (res.success) {
                toast.success('Draft deleted successfully');
                setDeleteDraftId(null);
                router.refresh();
            } else {
                toast.error(res.error || 'Failed to delete draft');
            }
        } catch (error) {
            console.error('Delete draft error:', error);
            toast.error('An error occurred while deleting draft');
        } finally {
            setIsDeleting(false);
        }
    };

    // Filter memos based on Folder, Classification Tab, and Search Query
    const filteredMemos = useMemo(() => {
        return memos.filter(memo => {
            // 1. Folder filter
            if (folder === 'inbox') {
                if (memo.folder !== 'inbox' && memo.folder !== 'actions') return false;
            } else if (folder === 'important') {
                // Decisions are history, not live mail; keep them out of Important
                if (memo.folder === 'decided') return false;
                const isStarred = memo.priority === 'High' || starredIds.has(memo.id);
                if (!isStarred) return false;
            } else if (folder === 'sent') {
                if (memo.folder !== 'sent') return false;
            } else if (folder === 'drafts') {
                if (memo.folder !== 'drafts') return false;
            } else if (folder === 'actions') {
                if (memo.folder !== 'actions') return false;
            } else if (folder === 'decided') {
                if (memo.folder !== 'decided') return false;
            }

            // 2. Classification Tab filter
            if (tab === 'primary') {
                // Primary: General info, Informational memos
                if (memo.is_budget_memo || memo.memo_type === 'Action' || memo.memo_type === 'Approval') return false;
            } else if (tab === 'budget') {
                // Budget requisitions
                if (!memo.is_budget_memo) return false;
            } else if (tab === 'accountant') {
                // Accountant queue view: focus the routed finance/budget memos
                if (!memo.is_budget_memo) return false;
            } else if (tab === 'actions') {
                // Signature / decisions / actions needed
                if (memo.memo_type !== 'Action' && memo.memo_type !== 'Approval' && memo.folder !== 'actions') return false;
            } else if (tab === 'policy') {
                // Official Strategic policies / Governance
                const strategicCategories = ['Strategic Policy', 'Exams', 'Policy'];
                if (!strategicCategories.includes(memo.category)) return false;
            }

            // 3. Search query filter
            if (search.trim()) {
                const q = search.toLowerCase();
                const titleMatch = memo.title?.toLowerCase().includes(q);
                const refMatch = memo.reference_number?.toLowerCase().includes(q);
                const creatorMatch = memo.creator_name?.toLowerCase().includes(q);
                const deptMatch = memo.department?.toLowerCase().includes(q);
                const contentMatch = memo.content?.replace(/<[^>]*>/g, '').toLowerCase().includes(q);
                
                if (!titleMatch && !refMatch && !creatorMatch && !deptMatch && !contentMatch) return false;
            }

            return true;
        });
    }, [memos, folder, tab, search, starredIds]);

    // Opens a memo and remembers this list (as shown) for Previous / Next on the memo page
    const memoHref = (memo: any) => folder === 'drafts' ? `/dashboard/memos/${memo.uuid}/edit` : `/dashboard/memos/${memo.uuid}`;
    const openMemo = (href: string) => {
        saveMemoList({
            listUrl: `/dashboard/tasks?folder=${encodeURIComponent(folder)}`,
            listLabel: FOLDER_TITLES[folder] ?? 'Inbox',
            hrefs: filteredMemos.map(memoHref),
        });
        router.push(href);
    };

    // Calculate unread counts under each tab for Inbox
    const tabCounts = useMemo(() => {
        const counts = { primary: 0, budget: 0, actions: 0, policy: 0, accountant: 0 };

        memos.forEach(memo => {
            // Only count unread received inbox items or active actions
            if (memo.folder !== 'inbox' && memo.folder !== 'actions') return;
            if (!memo.is_unread) return;

            if (memo.is_budget_memo) {
                counts.budget++;
                if (isAccountant) counts.accountant++;
            } else if (memo.memo_type === 'Action' || memo.memo_type === 'Approval' || memo.folder === 'actions') {
                counts.actions++;
            } else if (['Strategic Policy', 'Exams', 'Policy'].includes(memo.category)) {
                counts.policy++;
            } else {
                counts.primary++;
            }
        });

        return counts;
    }, [memos, isAccountant]);

    return (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col font-sans h-full min-h-[600px] animate-in fade-in duration-500">
            {/* Topbar: Title, Stats, Search */}
            <div className="p-5 md:p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50">
                <div className="space-y-1">
                    <div className="flex items-center gap-3.5">
                        <div className="w-10 h-10 bg-[#0b2a5b] text-white flex items-center justify-center font-bold shrink-0 rounded-full ring-2 ring-[#e3ac3a]/70 ring-offset-2">
                            {folder === 'inbox' && <Inbox size={18} />}
                            {folder === 'important' && <Star size={18} className="text-amber-400 fill-amber-400" />}
                            {folder === 'actions' && <AlertCircle size={18} />}
                            {folder === 'sent' && <Send size={18} />}
                            {folder === 'drafts' && <FileText size={18} />}
                            {folder === 'decided' && <CheckCircle2 size={18} />}
                        </div>
                        <div>
                            <h1 className="text-xl md:text-3xl font-medium text-[#0b2a5b] tracking-tight font-display">
                                {FOLDER_TITLES[folder] ?? folder}
                            </h1>
                            <p className="text-xs text-slate-500 font-medium">
                                {folder === 'decided'
                                    ? `${filteredMemos.length} memo${filteredMemos.length !== 1 ? 's' : ''} you have approved or rejected`
                                    : `Showing ${filteredMemos.length} item${filteredMemos.length !== 1 ? 's' : ''} in ${FOLDER_TITLES[folder] ?? folder}`}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Search Bar */}
                <div className="relative w-full sm:max-w-xs md:max-w-sm">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Search memos..."
                        className="w-full bg-white border border-slate-200 focus:border-blue-500 outline-none rounded-xl pl-11 pr-4 py-2.5 text-xs font-bold transition-all shadow-sm placeholder:text-slate-300 text-slate-700"
                    />
                </div>
            </div>

            {/* Classification Tabs (Gmail style) */}
            <div className="flex border-b border-slate-100 overflow-x-auto select-none shrink-0 scrollbar-none">
                {/* 1. All */}
                <button
                    onClick={() => setTab('all')}
                    className={cn(
                        "flex items-center gap-3 px-6 py-4.5 border-b-2 font-black text-xs uppercase tracking-widest transition-all shrink-0 relative",
                        tab === 'all'
                            ? "border-blue-600 text-blue-600 bg-blue-50/20"
                            : "border-transparent text-slate-400 hover:text-slate-600"
                    )}
                >
                    <Filter size={15} />
                    All Memos
                </button>

                {/* 2. Primary / General Memos */}
                <button
                    onClick={() => setTab('primary')}
                    className={cn(
                        "flex items-center gap-3 px-6 py-4.5 border-b-2 font-black text-xs uppercase tracking-widest transition-all shrink-0 relative",
                        tab === 'primary'
                            ? "border-blue-500 text-blue-600 bg-blue-50/10"
                            : "border-transparent text-slate-400 hover:text-slate-600"
                    )}
                >
                    <Inbox size={15} />
                    Primary
                    {tabCounts.primary > 0 && (
                        <span className="bg-blue-600 text-white font-bold text-[8px] px-1.5 py-0.5 rounded-full shrink-0">
                            {tabCounts.primary}
                        </span>
                    )}
                </button>

                {/* 3. Budget & Finance */}
                <button
                    onClick={() => setTab('budget')}
                    className={cn(
                        "flex items-center gap-3 px-6 py-4.5 border-b-2 font-black text-xs uppercase tracking-widest transition-all shrink-0 relative",
                        tab === 'budget'
                            ? "border-emerald-500 text-emerald-700 bg-emerald-50/10"
                            : "border-transparent text-slate-400 hover:text-slate-600"
                    )}
                >
                    <Wallet size={15} />
                    Budget & Finance
                    {tabCounts.budget > 0 && (
                        <span className="bg-emerald-600 text-white font-bold text-[8px] px-1.5 py-0.5 rounded-full shrink-0">
                            {tabCounts.budget}
                        </span>
                    )}
                </button>

                {isAccountant && (
                    <button
                        onClick={() => setTab('accountant')}
                        className={cn(
                            "flex items-center gap-3 px-6 py-4.5 border-b-2 font-black text-xs uppercase tracking-widest transition-all shrink-0 relative",
                            tab === 'accountant'
                                ? "border-emerald-500 text-emerald-700 bg-emerald-50/10"
                                : "border-transparent text-slate-400 hover:text-slate-600"
                        )}
                    >
                        <Landmark size={15} />
                        Accountant Queue
                        {tabCounts.accountant > 0 && (
                            <span className="bg-emerald-600 text-white font-bold text-[8px] px-1.5 py-0.5 rounded-full shrink-0">
                                {tabCounts.accountant}
                            </span>
                        )}
                    </button>
                )}

                {/* 4. Actions Required */}
                <button
                    onClick={() => setTab('actions')}
                    className={cn(
                        "flex items-center gap-3 px-6 py-4.5 border-b-2 font-black text-xs uppercase tracking-widest transition-all shrink-0 relative",
                        tab === 'actions'
                            ? "border-amber-500 text-amber-700 bg-amber-50/10"
                            : "border-transparent text-slate-400 hover:text-slate-600"
                    )}
                >
                    <AlertCircle size={15} />
                    Action Needed
                    {tabCounts.actions > 0 && (
                        <span className="bg-amber-500 text-white font-bold text-[8px] px-1.5 py-0.5 rounded-full shrink-0">
                            {tabCounts.actions}
                        </span>
                    )}
                </button>

                {/* 5. Policy & Strategic */}
                <button
                    onClick={() => setTab('policy')}
                    className={cn(
                        "flex items-center gap-3 px-6 py-4.5 border-b-2 font-black text-xs uppercase tracking-widest transition-all shrink-0 relative",
                        tab === 'policy'
                            ? "border-purple-500 text-purple-700 bg-purple-50/10"
                            : "border-transparent text-slate-400 hover:text-slate-600"
                    )}
                >
                    <ShieldCheck size={15} />
                    Policy & Strategy
                    {tabCounts.policy > 0 && (
                        <span className="bg-purple-600 text-white font-bold text-[8px] px-1.5 py-0.5 rounded-full shrink-0">
                            {tabCounts.policy}
                        </span>
                    )}
                </button>
            </div>

            {/* Memos List */}
            <div className="flex-grow overflow-y-auto min-h-[350px]">
                {filteredMemos.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-20 text-center space-y-4">
                        <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto border border-slate-100 text-slate-200">
                            <Clock size={32} />
                        </div>
                        <h3 className="text-sm font-black text-[#0b2a5b] uppercase tracking-wider">Inbox is Empty</h3>
                        <p className="text-xs text-slate-400 font-bold max-w-sm uppercase tracking-wider leading-relaxed">
                            No memos match the selected folder, filter tab, or search criteria.
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100">
                        {filteredMemos.map(memo => {
                            const isStarred = memo.priority === 'High' || starredIds.has(memo.id);
                            
                            return (
                                <div
                                    key={`${memo.folder}-${memo.id}-${memo.step_order ?? ''}`}
                                    onClick={() => openMemo(memoHref(memo))}
                                    className={cn(
                                        "flex items-center gap-4 px-6 py-4 hover:bg-slate-50 transition-all cursor-pointer relative group",
                                        memo.is_unread ? "bg-blue-50/20 border-l-4 border-l-blue-600" : "bg-white"
                                    )}
                                >
                                    {/* Action Box: Star Icon */}
                                    <button
                                        type="button"
                                        onClick={(e) => toggleStar(e, memo.id)}
                                        className="shrink-0 text-slate-300 hover:text-amber-500 transition-colors cursor-pointer"
                                    >
                                        <Star
                                            size={16}
                                            className={cn(
                                                "transition-all",
                                                isStarred ? "text-amber-500 fill-amber-500 scale-110" : "opacity-40 group-hover:opacity-100"
                                            )}
                                        />
                                    </button>

                                    {/* Title, with the sender and a preview of the message below it */}
                                    <div className="flex-grow min-w-0 flex items-start gap-3">
                                        <div
                                            aria-hidden
                                            className={cn(
                                                "mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center font-black text-[10px] uppercase shrink-0",
                                                memo.is_unread ? "bg-blue-600 text-white shadow-md shadow-blue-600/10" : "bg-slate-100 text-slate-400"
                                            )}
                                        >
                                            {memo.creator_name?.[0]}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className={cn(
                                                "text-xs truncate tracking-tight uppercase",
                                                memo.is_unread ? "font-black text-slate-800" : "font-bold text-slate-600"
                                            )}>
                                                {memo.title}
                                            </p>
                                            <p className="mt-0.5 flex items-baseline gap-1.5 min-w-0 text-[11px]">
                                                <span className={cn(
                                                    "shrink-0 max-w-[60%] truncate",
                                                    memo.is_unread ? "font-bold text-slate-700" : "font-semibold text-slate-500"
                                                )}>
                                                    {memo.creator_name}
                                                </span>
                                                {memo.content && (
                                                    <>
                                                        <span aria-hidden className="text-slate-300 shrink-0">·</span>
                                                        <span className="truncate font-medium text-slate-400">{memoPreview(memo.content)}</span>
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Attachment count & Badges */}
                                    <div className="shrink-0 flex items-center gap-2">
                                        {/* Paperclip */}
                                        {memo.attachment_count > 0 && (
                                            <span className="text-slate-300 group-hover:text-blue-500 transition-colors flex items-center gap-0.5 font-bold text-[9px] px-1 py-0.5 rounded bg-slate-50 border border-slate-100">
                                                <Paperclip size={10} />
                                                {memo.attachment_count}
                                            </span>
                                        )}
                                        {/* Budget Memo Requisition */}
                                        {memo.is_budget_memo === 1 && (
                                            <span className="bg-emerald-50 text-emerald-800 border border-emerald-100 text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg flex items-center gap-1">
                                                <Wallet size={9} />
                                                Budget
                                            </span>
                                        )}
                                        {/* Action Priority Badges */}
                                        {memo.action_type === 'Approval' && (
                                            <span className="bg-blue-600 text-white text-[8px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-sm shrink-0">
                                                <CheckSquare size={9} />
                                                Decision Step {memo.step_order}
                                            </span>
                                        )}
                                        {memo.action_type === 'Consultation' && (
                                            <span className="bg-purple-600 text-white text-[8px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-sm shrink-0">
                                                <MessageSquare size={9} />
                                                Input Requested
                                            </span>
                                        )}
                                        {memo.has_reply && (
                                            <span
                                                title={memo.replied_at ? `Last reply ${formatDate(memo.replied_at)}` : undefined}
                                                className="bg-sky-600 text-white text-[8px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-sm shrink-0"
                                            >
                                                <MessageSquare size={9} />
                                                Reply
                                            </span>
                                        )}
                                        {/* My decision (Decisions folder) */}
                                        {memo.my_decision && (
                                            <span
                                                title={memo.decided_at ? `Decided ${formatDate(memo.decided_at)}` : undefined}
                                                className={cn(
                                                    "text-[8px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded-lg flex items-center gap-1 border shrink-0",
                                                    memo.my_decision === 'Approved' ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"
                                                )}
                                            >
                                                {memo.my_decision === 'Approved' ? <Check size={9} /> : <AlertCircle size={9} />}
                                                {memo.my_decision}
                                                {memo.decided_at && <span className="font-bold normal-case tracking-normal opacity-70">· {formatDate(memo.decided_at)}</span>}
                                            </span>
                                        )}
                                        {/* Priority High Star */}
                                        {memo.priority === 'High' && (
                                            <span className="bg-red-50 text-red-600 border border-red-100 text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg shrink-0">
                                                Urgent
                                            </span>
                                        )}
                                    </div>

                                    {/* Quick Actions */}
                                    <div className="w-20 shrink-0 flex items-center justify-end gap-1.5">
                                        {folder === 'drafts' ? (
                                            <>
                                                <button
                                                    type="button"
                                                    title="Continue Editing"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        openMemo(`/dashboard/memos/${memo.uuid}/edit`);
                                                    }}
                                                    className="w-7 h-7 bg-blue-50 border border-blue-100 hover:bg-blue-600 hover:text-white rounded-lg flex items-center justify-center text-blue-600 transition-all shadow-sm"
                                                >
                                                    <Pencil size={12} />
                                                </button>
                                                <button
                                                    type="button"
                                                    title="Delete Draft"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setDeleteDraftId(memo.id);
                                                    }}
                                                    className="w-7 h-7 bg-red-50 border border-red-100 hover:bg-red-600 hover:text-white rounded-lg flex items-center justify-center text-red-600 transition-all shadow-sm"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </>
                                        ) : (
                                            <button
                                                type="button"
                                                title="Open Memo"
                                                onClick={(e) => { e.stopPropagation(); openMemo(`/dashboard/memos/${memo.uuid}`); }}
                                                className="w-7 h-7 bg-blue-50 border border-blue-100 hover:bg-blue-600 hover:text-white rounded-lg flex items-center justify-center text-blue-600 transition-all shadow-sm"
                                            >
                                                <ArrowRight size={13} />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <ConfirmationModal
                isOpen={deleteDraftId !== null}
                onClose={() => setDeleteDraftId(null)}
                onConfirm={handleDeleteDraft}
                title="Delete Draft Memo"
                description="Are you sure you want to permanently delete this draft memo? This action cannot be undone."
                confirmText="Delete Draft"
                isLoading={isDeleting}
            />
        </div>
    );
}
