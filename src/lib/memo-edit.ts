import { query } from '@/lib/db';
import { getRecipients } from '@/lib/actions';
import { getVendorOptions } from '@/lib/vendor-data';

export interface MemoEditData {
    memo: any;
    rejections: { id: number; comments: string; rejector_name: string; processed_at: string }[];
    recipients: any[];
    attachments: { id: number; file_name: string; file_size?: number }[];
    initialData: any;
}

/**
 * Everything the edit form needs for one of the user's own Draft memos: a draft never sent,
 * or one sent back after a rejection (then `rejections` lists why).
 * Returns { redirectTo } when the memo can't be edited by this user.
 */
export async function loadMemoForEdit(uuid: string, currentUserId: number): Promise<MemoEditData | { redirectTo: string }> {
    // Fetch the memo
    const memos = await query(
        `SELECT m.*, bi.year_id, bi.budget_category, bi.other_category
         FROM memos m
         LEFT JOIN memo_budget_info bi ON m.id = bi.memo_id
         WHERE m.uuid = ? LIMIT 1`,
        [uuid]
    ) as any[];

    if (memos.length === 0) return { redirectTo: '/dashboard/tasks?folder=sent' };
    const memo = memos[0];

    // Gate 1: must be creator
    if (memo.created_by !== currentUserId) return { redirectTo: `/dashboard/memos/${uuid}` };

    // Gate 2: must be in Draft
    if (memo.status !== 'Draft') return { redirectTo: `/dashboard/memos/${uuid}` };

    // Rejection records, if it was sent back (a plain draft has none)
    const rejections = await query(
        `SELECT a.id, a.comments, a.processed_at,
                COALESCE(CONCAT(hs.FirstName, ' ', hs.Surname), u.username) as rejector_name
         FROM memo_approvals a
         JOIN memo_system_users u ON a.approver_id = u.id
         LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
         WHERE a.memo_id = ? AND a.status = 'Rejected'
         ORDER BY a.processed_at DESC`,
        [memo.id]
    ) as any[];


    // Fetch existing recipients
    const existingRecipients = await query(
        `SELECT recipient_id, recipient_type FROM memo_recipients WHERE memo_id = ?`,
        [memo.id]
    ) as any[];

    // Fetch existing budget items
    const budgetItems = await query(
        `SELECT name, description, quantity, amount, total, attachment_path, vendor_id FROM memo_budget_items WHERE memo_id = ? ORDER BY id ASC`,
        [memo.id]
    ) as any[];

    const itemVendors = await getVendorOptions(budgetItems.map((i: any) => i.vendor_id));

    const formattedBudgetItems = budgetItems.map((item: any) => {
        let budget_category = memo.budget_category || '';
        let cleanDescription = item.description || '';
        const match = (item.description || '').match(/^\[(.*?)\]\s*(.*)$/);
        if (match) {
            budget_category = match[1];
            cleanDescription = match[2];
        }
        return {
            name: item.name,
            budget_category,
            description: cleanDescription,
            quantity: Number(item.quantity) || 1,
            amount: Number(item.amount) || 0,
            total: Number(item.total) || 0,
            attachment_path: item.attachment_path || null,
            vendor: itemVendors.get(Number(item.vendor_id)) ?? null,
        };
    });

    const attachments = await query(
        `SELECT id, file_name, file_size FROM attachments WHERE memo_id = ? ORDER BY id ASC`,
        [memo.id]
    ) as any[];

    const recipients = await getRecipients();

    const toIds  = existingRecipients.filter((r: any) => r.recipient_type === 'To').map((r: any) => r.recipient_id);
    const ccIds  = existingRecipients.filter((r: any) => r.recipient_type === 'CC').map((r: any) => r.recipient_id);
    const bccIds = existingRecipients.filter((r: any) => r.recipient_type === 'BCC').map((r: any) => r.recipient_id);

    return {
        memo,
        rejections,
        recipients,
        attachments: attachments.map((a: any) => ({ id: a.id, file_name: a.file_name, file_size: Number(a.file_size) || 0 })),
        initialData: {
                    title: memo.title,
                    department: memo.department,
                    category: memo.category,
                    priority: memo.priority,
                    memo_type: memo.memo_type,
                    expiry_date: memo.expiry_date ? new Date(memo.expiry_date).toISOString().split('T')[0] : '',
                    content: memo.content,
                    recipient_ids: toIds,
                    cc_ids: ccIds,
                    bcc_ids: bccIds,
                    year_id: memo.year_id || '',
                    budget_category: memo.budget_category || '',
                    other_category: memo.other_category || '',
                    budget_items: formattedBudgetItems,
        },
    };
}
