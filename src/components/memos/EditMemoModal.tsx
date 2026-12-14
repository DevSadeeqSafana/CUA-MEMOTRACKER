'use client';

import ComposeModal from './ComposeModal';
import EditMemoClient from '@/app/dashboard/memos/[uuid]/edit/EditMemoClient';
import type { MemoEditData } from '@/lib/memo-edit';

/** A draft (or a memo sent back after rejection) opened for editing in the Compose window. */
export default function EditMemoModal({ data, memoUuid, canManageVendors }: { data: MemoEditData; memoUuid: string; canManageVendors: boolean }) {
    const wasRejected = data.rejections.length > 0;
    return (
        <ComposeModal title={wasRejected ? 'Edit & Resubmit Memo' : 'Edit Draft'}>
            {({ onDirtyChange, onDone }) => (
                <EditMemoClient
                    memoId={data.memo.id}
                    memoUuid={memoUuid}
                    rejections={data.rejections}
                    recipients={data.recipients}
                    attachments={data.attachments}
                    initialData={data.initialData}
                    canManageVendors={canManageVendors}
                    variant="modal"
                    onDirtyChange={onDirtyChange}
                    onDone={onDone}
                />
            )}
        </ComposeModal>
    );
}
