export const dynamic = 'force-dynamic';
import { auth } from '@/auth';
import { getRecipients } from '@/lib/actions';
import { canManageVendors } from '@/lib/vendor-data';
import ComposeMemoModal from '@/components/memos/ComposeMemoModal';

// Compose clicked inside the dashboard: show the form in a modal over the current page.
// Opening /dashboard/memos/new directly (or reloading) shows the full page instead.
export default async function ComposeMemoModalPage() {
    const [recipients, session] = await Promise.all([getRecipients(), auth()]);
    return <ComposeMemoModal recipients={recipients} canManageVendors={canManageVendors(session)} />;
}
