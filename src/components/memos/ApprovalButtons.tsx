'use client';

import { useState } from 'react';
import { CheckCircle2, XCircle, Loader2, Landmark } from 'lucide-react';
import { approveMemo, rejectMemo } from '@/lib/actions';
import PromptModal from '@/components/ui/PromptModal';
import SendToAccountantModal, { remarkToCommentHtml, type SendToAccountantValues } from '@/components/memos/SendToAccountantModal';
import toast from 'react-hot-toast';

interface ApprovalButtonsProps {
    memoId: number;
    approvalId: number;
    // Approver-group members may also approve and send the memo to the Accountant
    canSendToAccountant?: boolean;
    memoTitle?: string;
    /** The memo's budget items total (0 when it has none) */
    requestedAmount?: number;
}

export default function ApprovalButtons({ memoId, approvalId, canSendToAccountant = false, memoTitle = 'This memo', requestedAmount = 0 }: ApprovalButtonsProps) {
    const [isLoading, setIsLoading] = useState(false);
    const [isCompleted, setIsCompleted] = useState(false);
    const [showRejectModal, setShowRejectModal] = useState(false);
    // null = closed; 'approve' = approve only; 'send' = approve and send to the Accountant
    const [approveMode, setApproveMode] = useState<null | 'approve' | 'send'>(null);

    const handleApprove = async (comments: string = '', sendToAccountant: boolean = false, finance?: SendToAccountantValues) => {
        setIsLoading(true);
        try {
            const result = await approveMemo(memoId, approvalId, comments, sendToAccountant, finance);
            if (result.success) {
                toast.success(sendToAccountant ? 'Memo approved and sent to the Accountant' : 'Memo approved successfully');
                setIsCompleted(true);
                setApproveMode(null);
            } else {
                toast.error((result as any).error || 'Failed to approve memo');
            }
        } catch (error) {
            console.error('Approve failed:', error);
            toast.error('An unexpected error occurred');
        } finally {
            setIsLoading(false);
        }
    };

    const handleReject = async (comments: string) => {
        setIsLoading(true);
        try {
            const result = await rejectMemo(memoId, approvalId, comments);
            if (result.success) {
                toast.success('Memo rejected with comments');
                setIsCompleted(true);
                setShowRejectModal(false);
            } else {
                toast.error((result as any).error || 'Failed to reject memo');
            }
        } catch (error) {
            console.error('Reject failed:', error);
            toast.error('An unexpected error occurred');
        } finally {
            setIsLoading(false);
        }
    };

    if (isCompleted) {
        return (
            <div className="flex items-center gap-3 px-6 py-3 bg-white/10 rounded-2xl border border-white/20 text-white font-bold animate-in zoom-in-95">
                <CheckCircle2 size={18} className="text-emerald-400" />
                Action Processed
            </div>
        );
    }

    return (
        <div className="flex flex-wrap gap-3 shrink-0">
            <button
                onClick={() => setShowRejectModal(true)}
                disabled={isLoading}
                className="flex items-center gap-2 px-6 py-2 bg-red-600 text-white hover:bg-red-700 rounded-xl transition-all font-bold text-xs uppercase tracking-widest disabled:opacity-50 shadow-lg shadow-red-900/20"
            >
                {isLoading ? <Loader2 className="animate-spin" size={14} /> : <XCircle size={14} />}
                Reject
            </button>
            <button
                onClick={() => setApproveMode('approve')}
                disabled={isLoading}
                className="flex items-center gap-2 px-8 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl transition-all font-bold text-xs uppercase tracking-widest disabled:opacity-50 shadow-lg shadow-emerald-900/20"
            >
                {isLoading ? <Loader2 className="animate-spin" size={14} /> : <CheckCircle2 size={14} />}
                Approve
            </button>
            {canSendToAccountant && (
                <button
                    onClick={() => setApproveMode('send')}
                    disabled={isLoading}
                    className="flex items-center gap-2 px-6 py-2 bg-[#e3ac3a] text-[#0b2a5b] hover:bg-[#d39b28] rounded-xl transition-all font-bold text-xs uppercase tracking-widest disabled:opacity-50 shadow-lg shadow-amber-900/20"
                >
                    {isLoading ? <Loader2 className="animate-spin" size={14} /> : <Landmark size={14} />}
                    Approve & Send to Accountant
                </button>
            )}

            <PromptModal
                isOpen={showRejectModal}
                onClose={() => setShowRejectModal(false)}
                onConfirm={handleReject}
                title="Reject Memo"
                description="Please provide a brief explanation for the rejection. This will be visible in the history."
                placeholder="Reason for rejection..."
                confirmText="Confirm Rejection"
                required
                isLoading={isLoading}
            />

            <PromptModal
                isOpen={approveMode === 'approve'}
                onClose={() => setApproveMode(null)}
                onConfirm={(comments) => handleApprove(comments, false)}
                title="Approve Memo"
                description="Optional: Add a signature note or administrative comment to this approval."
                placeholder="Write a note (optional)..."
                confirmText="Approve Memo"
                isLoading={isLoading}
            />

            <SendToAccountantModal
                isOpen={approveMode === 'send'}
                onClose={() => setApproveMode(null)}
                onConfirm={(values) => handleApprove(remarkToCommentHtml(values.remark), true, values)}
                memoTitle={memoTitle}
                requestedAmount={requestedAmount}
                title="Approve & Send to Accountant"
                description={`Your approval of "${memoTitle}" also sends it to the Accountant's desk for financial processing.`}
                confirmText="Approve & Send"
                isLoading={isLoading}
            />
        </div>
    );
}
