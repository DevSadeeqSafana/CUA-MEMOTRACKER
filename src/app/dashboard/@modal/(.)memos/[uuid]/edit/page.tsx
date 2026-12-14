export const dynamic = 'force-dynamic';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { canManageVendors } from '@/lib/vendor-data';
import { loadMemoForEdit } from '@/lib/memo-edit';
import EditMemoModal from '@/components/memos/EditMemoModal';

// Edit clicked on a draft inside the dashboard: open it in the Compose window over the
// current page. Opening /dashboard/memos/<uuid>/edit directly shows the full page instead.
export default async function EditMemoModalPage({ params }: { params: Promise<{ uuid: string }> }) {
    const { uuid } = await params;
    const session = await auth();
    if (!session?.user?.id) redirect('/');

    const data = await loadMemoForEdit(uuid, parseInt(session.user.id));
    if ('redirectTo' in data) redirect(data.redirectTo);

    // The memo is plain data (dates as strings) so it can be passed to the client
    const safe = JSON.parse(JSON.stringify(data));
    return <EditMemoModal data={safe} memoUuid={uuid} canManageVendors={canManageVendors(session)} />;
}
