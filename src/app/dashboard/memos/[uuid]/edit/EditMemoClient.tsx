'use client';

import { useState } from 'react';
import MemoForm from '@/components/memos/MemoForm';
import { updateRejectedMemo, updateDraftMemo } from '@/lib/actions';
import { appendGeneralAttachments, UploadError } from '@/lib/client-upload';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { AlertTriangle, ArrowLeft, Clock, User } from 'lucide-react';
import Link from 'next/link';
import CommentContent from '@/components/memos/CommentContent';

interface RejectionRecord {
    id: number;
    comments: string;
    rejector_name: string;
    processed_at: string;
}

interface EditMemoClientProps {
    memoId: number;
    memoUuid: string;
    rejections: RejectionRecord[];
    recipients: any[];
    initialData: any;
    attachments: { id: number; file_name: string; file_size?: number }[];
    canManageVendors?: boolean;
    /** 'modal': only the form, for the Compose window */
    variant?: 'page' | 'modal';
    onDirtyChange?: (dirty: boolean) => void;
    onDone?: () => void;
}

export default function EditMemoClient({
    memoId,
    memoUuid,
    rejections,
    recipients,
    initialData,
    attachments,
    canManageVendors = false,
    variant = 'page',
    onDirtyChange,
    onDone,
}: EditMemoClientProps) {
    // Sent back after a rejection: "resubmit". Otherwise a plain draft: "send".
    const wasRejected = rejections.length > 0;
    const [isLoading, setIsLoading] = useState(false);
    const router = useRouter();

    const handleFormSubmit = async (data: any, isDraft: boolean) => {
        setIsLoading(true);
        try {
            const formData = new FormData();
            formData.append('title',           data.title);
            formData.append('content',         data.content);
            formData.append('department',      data.department);
            formData.append('category',        data.category);
            formData.append('custom_category', data.custom_category || '');
            formData.append('priority',        data.priority);
            formData.append('memo_type',       data.memo_type);
            formData.append('expiry_date',     data.expiry_date || '');
            formData.append('recipient_ids',   JSON.stringify(data.recipient_ids));
            formData.append('cc_ids',          JSON.stringify(data.cc_ids  || []));
            formData.append('bcc_ids',         JSON.stringify(data.bcc_ids || []));
            const items: any[] = data.budget_items || [];
            formData.append('is_budget_memo', items.length > 0 ? 'true' : 'false');
            if (items.length > 0) {
                formData.append('year_id',         data.year_id         || '');
                formData.append('budget_category', data.budget_category || '');
                formData.append('other_category',  data.other_category  || '');
                // New item files are uploaded below; saved ones stay as attachment_path
                const cleanedItems = items.map((item: any, index: number) => {
                    const { file, vendor, ...rest } = item;
                    if (file instanceof File) formData.append(`budget_item_file_${index}`, file);
                    return { ...rest, vendor_id: vendor?.id ?? null };
                });
                formData.append('budget_items', JSON.stringify(cleanedItems));
            }

            formData.append('removed_attachment_ids', JSON.stringify(data.removed_attachment_ids || []));
            const newFiles: File[] = data.attachments || [];
            const toastId = newFiles.length > 0 ? toast.loading(`Uploading attachments (0/${newFiles.length})…`) : undefined;
            try {
                await appendGeneralAttachments(formData, newFiles, (done, total) =>
                    toast.loading(`Uploading attachments (${done}/${total})…`, { id: toastId }));
                if (toastId) toast.dismiss(toastId);
            } catch (e: any) {
                toast.error(e instanceof UploadError ? e.message : "We couldn't upload your attachments. Please try again.", toastId ? { id: toastId } : undefined);
                return;
            }

            const result = wasRejected
                ? await updateRejectedMemo(memoId, formData, !isDraft)
                : await updateDraftMemo(memoId, formData, !isDraft);

            if (result.success) {
                toast.success(
                    isDraft
                        ? 'Changes saved as draft.'
                        : wasRejected ? 'Memo resubmitted for review!' : 'Memo sent'
                );
                onDone?.();
                router.push(`/dashboard/memos/${result.memoUuid}`);
            } else {
                toast.error(result.error || 'Something went wrong.');
            }
        } catch (err) {
            toast.error('An unexpected error occurred.');
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    const form = (
        <MemoForm
            initialData={initialData}
            onSubmit={handleFormSubmit}
            isLoading={isLoading}
            recipients={recipients}
            existingAttachments={attachments}
            canManageVendors={canManageVendors}
            variant={variant}
            onDirtyChange={onDirtyChange}
        />
    );
    if (variant === 'modal') {
        if (!wasRejected) return form;
        // Sent back: keep the reasons in view above the form
        return (
            <div className="h-full flex flex-col min-h-0">
                <div className="shrink-0 max-h-36 overflow-y-auto px-5 sm:px-6 py-3 bg-red-50 border-b border-red-100">
                    <p className="text-[10px] font-black text-red-600 uppercase tracking-[0.18em] flex items-center gap-1.5">
                        <AlertTriangle size={12} /> Rejected: revise and resubmit
                    </p>
                    {rejections.map(r => (
                        <div key={r.id} className="mt-1.5 text-xs text-red-800">
                            <span className="font-bold">{r.rejector_name}: </span>
                            <CommentContent value={r.comments} className="inline" />
                        </div>
                    ))}
                </div>
                <div className="flex-1 min-h-0">{form}</div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Back link */}
            <Link
                href={`/dashboard/memos/${memoUuid}`}
                className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-[#0b2a5b] transition-all group px-4 py-2 bg-white border border-slate-200 rounded-2xl shadow-sm"
            >
                <ArrowLeft size={13} className="group-hover:-translate-x-1 transition-transform" />
                Back to Memo
            </Link>

            {/* Rejection reason banner */}
            {wasRejected && (
            <div className="bg-red-50 border border-red-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-6 py-4 border-b border-red-100 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                        <AlertTriangle size={16} />
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-red-600 uppercase tracking-[0.2em]">
                            Memo Rejected — Revision Required
                        </p>
                        <p className="text-[11px] text-red-400 font-medium mt-0.5">
                            Address the issues below then save or resubmit.
                        </p>
                    </div>
                </div>

                <div className="divide-y divide-red-100">
                    {rejections.map((r) => (
                        <div key={r.id} className="px-6 py-4 space-y-2">
                            <div className="flex items-center gap-3 flex-wrap">
                                <div className="flex items-center gap-1.5 text-[10px] font-black text-red-500 uppercase tracking-widest">
                                    <User size={11} />
                                    {r.rejector_name}
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px] text-red-400 font-bold">
                                    <Clock size={10} />
                                    {r.processed_at
                                        ? new Date(r.processed_at).toLocaleDateString('en-GB', {
                                              day: '2-digit', month: 'short', year: 'numeric',
                                              hour: '2-digit', minute: '2-digit',
                                          })
                                        : ''}
                                </div>
                            </div>
                            <CommentContent
                                value={r.comments}
                                className="text-sm text-red-800 font-medium leading-relaxed bg-red-100/50 rounded-xl px-4 py-3 border border-red-100"
                            />
                        </div>
                    ))}
                </div>
            </div>

            )}

            {/* Page heading */}
            <div className="px-1">
                <h1 className="text-xl font-medium text-[#0b2a5b] font-display tracking-tight">
                    {wasRejected ? 'Edit & Resubmit Memo' : 'Edit Draft'}
                </h1>
                <p className="text-[11px] text-slate-400 font-medium mt-1">
                    Make corrections based on the feedback above, then resubmit for review.
                </p>
            </div>

            {form}
        </div>
    );
}
