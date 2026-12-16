'use client';

import ComposeModal from './ComposeModal';
import NewMemoClient from '@/app/dashboard/memos/new/NewMemoClient';

/** Compose opened from anywhere in the dashboard: the new-memo form in a modal window. */
export default function ComposeMemoModal({ recipients, canManageVendors }: { recipients: any[]; canManageVendors: boolean }) {
    return (
        <ComposeModal title="New Memo">
            {({ onDirtyChange, onDone }) => (
                <NewMemoClient
                    recipients={recipients}
                    canManageVendors={canManageVendors}
                    variant="modal"
                    onDirtyChange={onDirtyChange}
                    onDone={onDone}
                />
            )}
        </ComposeModal>
    );
}
