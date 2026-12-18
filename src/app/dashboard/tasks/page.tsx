export const dynamic = 'force-dynamic';
import { auth } from '@/auth';
import { query } from '@/lib/db';
import { Inbox } from 'lucide-react';
import MemoInboxContainer from '@/components/memos/MemoInboxContainer';

export default async function MemoCenterPage({
    searchParams,
}: {
    searchParams: Promise<{ folder?: string; tab?: string }>;
}) {
    const resolvedSearchParams = await searchParams;
    const session = await auth();
    if (!session?.user) return null;
    const userId = session.user.id;
    const userRoles = (session.user as any)?.role || [];
    const isAccountant = userRoles.includes('Accountant') || userRoles.includes('Administrator') || String(session.user.email || '').toLowerCase().includes('chidi.ojiako');
    const folder = resolvedSearchParams.folder || 'inbox';

    // 1. Fetch distributed memos (Memos sent to the user as a recipient)
    const distributedQ = query(`
        SELECT m.id, m.uuid, m.title, m.reference_number, m.content, m.priority, m.memo_type, m.category, m.status, m.created_at, m.department,
               COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name,
               mr.read_at, mr.acknowledged_at,
               EXISTS (SELECT 1 FROM memo_budget_items bit WHERE bit.memo_id = m.id) as is_budget_memo,
               (SELECT COUNT(*) FROM attachments a WHERE a.memo_id = m.id) as attachment_count
        FROM memos m
        JOIN memo_recipients mr ON m.id = mr.memo_id
        JOIN memo_system_users u ON m.created_by = u.id
        LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
        WHERE mr.recipient_id = ? AND m.status = 'Distributed'
        ORDER BY m.created_at DESC
    `, [userId]);

    // 2. Fetch pending approvals (Memos waiting for this user's approval)
    const approvalsQ = query(`
        SELECT m.id, m.uuid, m.title, m.reference_number, m.content, m.priority, m.memo_type, m.category, m.status, m.created_at, m.department,
               COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name,
               a.step_order, a.id as approval_id,
               EXISTS (SELECT 1 FROM memo_budget_items bit WHERE bit.memo_id = m.id) as is_budget_memo,
               (SELECT COUNT(*) FROM attachments a WHERE a.memo_id = m.id) as attachment_count
        FROM memos m 
        JOIN memo_approvals a ON m.id = a.memo_id 
        JOIN memo_system_users u ON m.created_by = u.id 
        LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
        WHERE a.approver_id = ? 
        AND a.status = 'Pending' 
        AND NOT EXISTS (
            SELECT 1 FROM memo_approvals a2 
            WHERE a2.memo_id = m.id 
            AND a2.step_order < a.step_order 
            AND a2.status != 'Approved'
        )
        ORDER BY m.created_at DESC
    `, [userId]);

    // 3. Fetch pending consultations (Forwards requiring user response)
    const consultationsQ = query(`
        SELECT m.id, m.uuid, m.title, m.reference_number, m.content, m.priority, m.memo_type, m.category, m.status, m.created_at, m.department,
               COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name,
               c.created_at as forwarded_at, c.id as consultation_id,
               COALESCE(CONCAT(fhs.FirstName, ' ', IFNULL(CONCAT(fhs.MiddleName, ' '), ''), fhs.Surname), fu.username) as forwarded_by, 
               EXISTS (SELECT 1 FROM memo_budget_items bit WHERE bit.memo_id = m.id) as is_budget_memo,
               (SELECT COUNT(*) FROM attachments a WHERE a.memo_id = m.id) as attachment_count
        FROM memos m
        JOIN memo_consultations c ON m.id = c.memo_id
        JOIN memo_system_users u ON m.created_by = u.id
        LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
        JOIN memo_system_users fu ON c.from_user_id = fu.id
        LEFT JOIN hr_staff fhs ON fu.staff_id = fhs.StaffID
        WHERE c.to_user_id = ? AND c.type = 'Forward'
        AND NOT EXISTS (
            SELECT 1 FROM memo_consultations r 
            WHERE r.parent_id = c.id AND r.from_user_id = ? AND r.type = 'Response'
        )
        ORDER BY c.created_at DESC
    `, [userId, userId]);

    // 4. Fetch created memos (Sent items & drafts created by this user)
    const createdQ = query(`
        SELECT m.id, m.uuid, m.title, m.reference_number, m.content, m.priority, m.memo_type, m.category, m.status, m.created_at, m.department,
               COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name,
               EXISTS (SELECT 1 FROM memo_budget_items bit WHERE bit.memo_id = m.id) as is_budget_memo,
               (SELECT COUNT(*) FROM attachments a WHERE a.memo_id = m.id) as attachment_count
        FROM memos m
        JOIN memo_system_users u ON m.created_by = u.id
        LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
        WHERE m.created_by = ?
        ORDER BY m.created_at DESC
    `, [userId]);

    // 5. Fetch approval decisions this user has already made (the "My Decisions" folder)
    const decidedQ = query(`
        SELECT m.id, m.uuid, m.title, m.reference_number, m.content, m.priority, m.memo_type, m.category, m.status, m.created_at, m.department,
               COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name,
               a.status as my_decision, a.processed_at as decided_at, a.step_order,
               EXISTS (SELECT 1 FROM memo_budget_items bit WHERE bit.memo_id = m.id) as is_budget_memo,
               (SELECT COUNT(*) FROM attachments att WHERE att.memo_id = m.id) as attachment_count
        FROM memos m
        JOIN memo_approvals a ON m.id = a.memo_id
        JOIN memo_system_users u ON m.created_by = u.id
        LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
        WHERE a.approver_id = ? AND a.status IN ('Approved', 'Rejected')
        ORDER BY a.processed_at DESC
        LIMIT 100
    `, [userId]);

    // 6. Memos on which this user received a reply (email-style replies with To/CC/BCC)
    const repliedToQ = query(`
        SELECT m.id, m.uuid, m.title, m.reference_number, m.content, m.priority, m.memo_type, m.category, m.status, m.created_at, m.department,
               COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name,
               MAX(mr.created_at) as replied_at,
               SUM(rr.read_at IS NULL) as unread_replies,
               EXISTS (SELECT 1 FROM memo_budget_items bit WHERE bit.memo_id = m.id) as is_budget_memo,
               (SELECT COUNT(*) FROM attachments att WHERE att.memo_id = m.id) as attachment_count
        FROM memo_reply_recipients rr
        JOIN memo_replies mr ON mr.id = rr.reply_id
        JOIN memos m ON m.id = mr.memo_id
        JOIN memo_system_users u ON m.created_by = u.id
        LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
        WHERE rr.user_id = ?
        GROUP BY m.id
        ORDER BY replied_at DESC
        LIMIT 200
    `, [userId]).catch(() => []);

    // The six lists are independent: fetch them together (one round trip instead of six)
    const [distributed, approvals, consultations, created, decided, repliedTo] = await Promise.all([
        distributedQ, approvalsQ, consultationsQ, createdQ, decidedQ, repliedToQ,
    ]) as any[][];

    // --- Unify Memos List ---
    const unifiedMemos: any[] = [];
    const memoIdsSeen = new Set<string>();

    // Add Pending Approvals
    approvals.forEach(m => {
        const key = `action-approval-${m.id}`;
        if (!memoIdsSeen.has(key)) {
            memoIdsSeen.add(key);
            unifiedMemos.push({
                ...m,
                folder: 'actions',
                is_unread: true,
                read_state: 'action',
                is_starred: m.priority === 'High',
                action_type: 'Approval'
            });
        }
    });

    // Add Pending Consultations
    consultations.forEach(m => {
        const key = `action-consultation-${m.id}`;
        if (!memoIdsSeen.has(key)) {
            memoIdsSeen.add(key);
            unifiedMemos.push({
                ...m,
                folder: 'actions',
                is_unread: true,
                read_state: 'action',
                is_starred: m.priority === 'High',
                action_type: 'Consultation',
                forwarded_by: m.forwarded_by
            });
        }
    });

    // Add Distributed Inbox Memos
    distributed.forEach(m => {
        const key = `inbox-${m.id}`;
        if (!memoIdsSeen.has(key)) {
            memoIdsSeen.add(key);
            unifiedMemos.push({
                ...m,
                folder: 'inbox',
                is_unread: m.acknowledged_at === null,
                // new: never opened; opened: read but not acknowledged; done: acknowledged
                read_state: m.read_at === null ? 'new' : m.acknowledged_at === null ? 'opened' : 'done',
                is_starred: m.priority === 'High',
                action_type: null
            });
        }
    });

    // Add replies received: flag the memo's inbox row if it has one, else list it in the inbox
    repliedTo.forEach(m => {
        const unread = Number(m.unread_replies) > 0;
        const existing = unifiedMemos.find(x => x.id === m.id && x.folder === 'inbox');
        if (existing) {
            existing.has_reply = true;
            existing.replied_at = m.replied_at;
            existing.is_unread = existing.is_unread || unread;
            if (unread) existing.read_state = 'new';
        } else if (!memoIdsSeen.has(`reply-${m.id}`)) {
            memoIdsSeen.add(`reply-${m.id}`);
            unifiedMemos.push({
                ...m,
                folder: 'inbox',
                is_unread: unread,
                read_state: unread ? 'new' : 'done',
                is_starred: m.priority === 'High',
                action_type: null,
                has_reply: true
            });
        }
    });

    // Add User Created Memos (Sent and Drafts)
    created.forEach(m => {
        const folderType = m.status === 'Draft' ? 'drafts' : 'sent';
        const key = `${folderType}-${m.id}`;
        if (!memoIdsSeen.has(key)) {
            memoIdsSeen.add(key);
            unifiedMemos.push({
                ...m,
                folder: folderType,
                is_unread: false,
                read_state: 'done',
                is_starred: m.priority === 'High',
                action_type: null
            });
        }
    });

    // Add Decisions (one row per decision; a memo can come back to the same approver at another step)
    decided.forEach(m => {
        const key = `decided-${m.id}-${m.step_order}`;
        if (!memoIdsSeen.has(key)) {
            memoIdsSeen.add(key);
            unifiedMemos.push({
                ...m,
                folder: 'decided',
                is_unread: false,
                read_state: 'done',
                is_starred: m.priority === 'High',
                action_type: null
            });
        }
    });

    // Sort combined list chronologically (Newest first); decisions sort by when they were made
    const sortDate = (m: { decided_at?: string | Date; replied_at?: string | Date; created_at: string | Date }) => new Date(m.decided_at || m.replied_at || m.created_at).getTime();
    unifiedMemos.sort((a, b) => sortDate(b) - sortDate(a));

    return (
        <div className="space-y-6 animate-in fade-in duration-700">
            <MemoInboxContainer memos={unifiedMemos} initialFolder={folder} isAccountant={isAccountant} />
        </div>
    );
}
