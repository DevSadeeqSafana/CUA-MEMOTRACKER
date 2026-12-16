export const dynamic = 'force-dynamic';

import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import EditMemoClient from './EditMemoClient';
import { canManageVendors } from '@/lib/vendor-data';
import { loadMemoForEdit } from '@/lib/memo-edit';

export default async function EditMemoPage({
    params,
}: {
    params: Promise<{ uuid: string }>;
}) {
    const { uuid } = await params;
    const session = await auth();
    if (!session?.user?.id) redirect('/');

    const data = await loadMemoForEdit(uuid, parseInt(session.user.id));
    if ('redirectTo' in data) redirect(data.redirectTo);

    return (
        <div className="container mx-auto pb-10">
            <EditMemoClient
                memoId={data.memo.id}
                memoUuid={uuid}
                rejections={data.rejections}
                recipients={data.recipients}
                canManageVendors={canManageVendors(session)}
                attachments={data.attachments}
                initialData={data.initialData}
            />
        </div>
    );
}
