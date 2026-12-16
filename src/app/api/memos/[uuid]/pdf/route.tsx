import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { auth } from '@/auth';
import { query } from '@/lib/db';
import MemoPdf, { MemoPdfData } from '@/lib/pdf/MemoPdf';
import { getVendorOption } from '@/lib/vendor-data';
import { buildMemoPdfWithAttachments, type PdfAttachment } from '@/lib/pdf/pdf-attachments';
import { loadMemoAuditTrail } from '@/lib/memo-audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Attachments are downloaded and merged in, which can take a while for large memos
export const maxDuration = 120;

// DB rows are untyped mysql2 results
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const PERSON_NAME = `COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username)`;

/** GET /api/memos/:uuid/pdf: official PDF copy of a memo, for any signed-in user. */
export async function GET(request: Request, { params }: { params: Promise<{ uuid: string }> }) {
    const session = await auth();
    if (!session?.user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { uuid } = await params;

    try {
        const memos = await query(
            `SELECT m.*, ${PERSON_NAME} as creator_name, hd.DesignationName as creator_designation,
                    bi.year_id, bi.budget_category, bi.other_category,
                CASE WHEN fy.EntryID IS NULL THEN NULL
                     ELSE CONCAT(YEAR(fy.StartDate), ' - ', YEAR(fy.EndDate), ' Fiscal Year') END AS fiscal_year_name
             FROM memos m
             JOIN memo_system_users u ON m.created_by = u.id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             LEFT JOIN hr_designation hd ON hs.DesignationID = hd.EntryID
             LEFT JOIN memo_budget_info bi ON m.id = bi.memo_id
             LEFT JOIN hr_finance_year fy ON fy.EntryID = bi.year_id
             WHERE m.uuid = ?`,
            [uuid]
        ) as Row[];
        if (memos.length === 0) {
            return NextResponse.json({ error: 'Memo not found' }, { status: 404 });
        }
        const memo = memos[0];

        const [recipients, approvals, budgetItems, attachments] = await Promise.all([
            // BCC recipients and the VC are deliberately left off the document
            query(
                `SELECT mr.recipient_type, ${PERSON_NAME} as name, hd.DesignationName as designation, u.department
                 FROM memo_recipients mr
                 JOIN memo_system_users u ON mr.recipient_id = u.id
                 LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
                 LEFT JOIN hr_designation hd ON hs.DesignationID = hd.EntryID
                 WHERE mr.memo_id = ? AND mr.recipient_type IN ('To', 'CC')
                   AND NOT EXISTS (
                       SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id
                       WHERE ur.user_id = u.id AND r.name = 'VC'
                   )
                 ORDER BY FIELD(mr.recipient_type, 'To', 'CC'), name ASC`,
                [memo.id]
            ) as Promise<Row[]>,
            query(
                `SELECT a.status, a.processed_at, ${PERSON_NAME} as name, hd.DesignationName as designation, u.department
                 FROM memo_approvals a
                 JOIN memo_system_users u ON a.approver_id = u.id
                 LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
                 LEFT JOIN hr_designation hd ON hs.DesignationID = hd.EntryID
                 WHERE a.memo_id = ?
                 ORDER BY a.step_order ASC`,
                [memo.id]
            ) as Promise<Row[]>,
            query(
                `SELECT bi.*, v.vendor_name FROM memo_budget_items bi
                 LEFT JOIN inventory_vendor v ON v.vendor_id = bi.vendor_id
                 WHERE bi.memo_id = ? ORDER BY bi.id ASC`,
                [memo.id]
            ) as Promise<Row[]>,
            query(
                `SELECT a.*, ${PERSON_NAME} as uploader_name
                 FROM attachments a
                 LEFT JOIN memo_system_users u ON a.uploaded_by = u.id
                 LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
                 WHERE a.memo_id = ? ORDER BY a.uploaded_at ASC, a.id ASC`,
                [memo.id]
            ) as Promise<Row[]>,
        ]);

        // Log this download first so the PDF's own audit trail includes it
        await query(
            'INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, ?, ?, ?, ?)',
            [session.user.id, 'DOWNLOAD_MEMO_PDF', 'memos', memo.id, JSON.stringify({ reference: memo.reference_number })]
        ).catch(err => console.error('Failed to audit PDF download:', err));
        const auditTrail = await loadMemoAuditTrail(memo.id);

        // Memo attachments, then documents attached to individual budget lines
        const fileAttachments: PdfAttachment[] = [
            ...attachments.map(a => ({
                name: a.file_name || 'Attachment',
                url: String(a.file_path || ''),
                type: a.file_type,
                size: a.file_size,
                uploadedBy: a.uploader_name,
                uploadedAt: a.uploaded_at,
                note: a.reason,
            })),
            ...budgetItems.filter(item => item.attachment_path).map(item => ({
                name: `Budget line: ${item.name || 'item'} (${decodeURIComponent(String(item.attachment_path).split('/').pop() || 'document')})`,
                url: String(item.attachment_path),
            })),
        ].filter(a => a.url);

        // Older memos named one vendor on the memo; newer ones name it on each item
        const vendor = memo.vendor_id && budgetItems.length === 0 ? await getVendorOption(Number(memo.vendor_id)) : null;

        const data: MemoPdfData = {
            title: memo.title,
            vendor: vendor ? { name: vendor.name, contact: [vendor.email, vendor.phone, vendor.address].filter(Boolean).join(' · ') || null } : null,
            referenceNumber: memo.reference_number,
            createdAt: memo.created_at,
            status: memo.status,
            priority: memo.priority,
            memoType: memo.memo_type,
            category: memo.category,
            // Memo references link to the live memo, so make their relative links absolute
            contentHtml: String(memo.content || '').replace(/href="\/dashboard\//g, `href="${new URL(request.url).origin}/dashboard/`),
            from: { name: memo.creator_name, designation: memo.creator_designation, department: memo.department },
            to: recipients.filter(r => r.recipient_type === 'To').map(r => ({ name: r.name, designation: r.designation, department: r.department })),
            cc: recipients.filter(r => r.recipient_type === 'CC').map(r => ({ name: r.name, designation: r.designation, department: r.department })),
            through: approvals.map(a => ({ name: a.name, designation: a.designation, department: a.department, status: a.status, decidedAt: a.processed_at })),
            budget: budgetItems.length > 0 ? {
                year: memo.fiscal_year_name || memo.year_id,
                category: memo.budget_category === 'Others' ? memo.other_category : memo.budget_category,
                items: budgetItems.map(item => {
                    // Descriptions are stored as "[Category] description"
                    const match = String(item.description || '').match(/^\[(.*?)\]\s*(.*)$/);
                    return {
                        category: match ? match[1] : null,
                        description: match ? match[2] : item.description,
                        vendor: item.vendor_name || null,
                        quantity: item.quantity,
                        amount: parseFloat(item.amount) || 0,
                        total: parseFloat(item.total) || 0,
                    };
                }),
            } : null,
            attachments: fileAttachments.map(a => a.name),
            auditTrail,
            generatedBy: session.user.name || session.user.email || 'Staff',
            generatedAt: new Date(),
        };

        const memoPdf = await renderToBuffer(<MemoPdf memo={data} />);
        const pdf = await buildMemoPdfWithAttachments(new Uint8Array(memoPdf), fileAttachments, new URL(request.url).origin);

        const safeName = String(memo.reference_number || memo.title || 'memo').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'memo';
        return new NextResponse(new Uint8Array(pdf), {
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="${safeName}.pdf"`,
                'Cache-Control': 'private, no-store',
            },
        });
    } catch (error) {
        console.error('Memo PDF generation failed:', error);
        return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 });
    }
}
