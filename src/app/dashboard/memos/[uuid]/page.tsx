import { auth } from '@/auth';
import { MobileCard, MobileCardList } from '@/components/ui/MobileCard';
import { query } from '@/lib/db';
import { notFound } from 'next/navigation';
import {
    Calendar,
    Building,
    Building2,
    FileText,
    Clock,
    CheckCircle2,
    Paperclip,
    ShieldCheck,
    Tag,
    History,
    Users,
    Wallet,
    Target,
    Pencil,
    AlertTriangle,
    XCircle,
    BellRing
} from 'lucide-react';
import Link from 'next/link';
import DownloadPdfButton from '@/components/memos/DownloadPdfButton';
import { cn, formatDate } from '@/lib/utils';
import ApprovalButtons from '@/components/memos/ApprovalButtons';
import AcknowledgeButton from '@/components/memos/AcknowledgeButton';
import SendToAccountantButton from '@/components/memos/SendToAccountantButton';
import MarkAsRead from '@/components/memos/MarkAsRead';
import AuditTrailButton from '@/components/memos/AuditTrailButton';
import { loadMemoAuditTrail } from '@/lib/memo-audit';
import ReviewerDecisionPanel from '@/components/memos/ReviewerDecisionPanel';
import LineManagerRoutingAdjustment from '@/components/memos/LineManagerRoutingAdjustment';
import ConsultationThread from '@/components/memos/ConsultationThread';
import DocumentPreviewModal from '@/components/memos/DocumentPreviewModal';
import AddAttachmentButton from '@/components/memos/AddAttachmentButton';
import { getRecipients, getManagers, getConsultations, isCurrentUserApproverGroupMember, getMemoReplies, isMemoReplyParticipant } from '@/lib/actions';
import MemoRepliesThread, { MemoReplyButton } from '@/components/memos/MemoReplies';
import CommentContent from '@/components/memos/CommentContent';
import { getVendorOption } from '@/lib/vendor-data';
import { getImprestForMemo } from '@/lib/imprest';
import { canViewFinanceReports } from '@/lib/finance-report';
import ImprestPanel from '@/components/memos/ImprestPanel';
import MemoPager from '@/components/memos/MemoPager';
import BuzzButton from '@/components/memos/BuzzButton';
import { buzzTargetViews, canSendBuzz, computeBuzzTargets, loadMemoBuzzStats } from '@/lib/buzz-data';

export default async function MemoDetailsPage({
    params,
}: {
    params: Promise<{ uuid: string }>;
}) {
    const { uuid: memoUuid } = await params;
    const session = await auth();
    if (!session?.user?.id) return null;
    const currentUserId = parseInt(session.user.id);

    // Fetch memo with creator details and potential budget info
    const memos = await query(
        `SELECT m.*, 
                COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as creator_name, 
                u.email as creator_email, u.line_manager_id as creator_line_manager_id,
                bi.year_id, bi.budget_category, bi.other_category,
                CASE WHEN fy.EntryID IS NULL THEN NULL
                     ELSE CONCAT(YEAR(fy.StartDate), ' - ', YEAR(fy.EndDate), ' Fiscal Year') END AS fiscal_year_name
         FROM memos m 
         JOIN memo_system_users u ON m.created_by = u.id 
         LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
         LEFT JOIN memo_budget_info bi ON m.id = bi.memo_id
             LEFT JOIN hr_finance_year fy ON fy.EntryID = bi.year_id
         WHERE m.uuid = ?`,
        [memoUuid]
    ) as any[];

    if (memos.length === 0) {
        notFound();
    }

    const memo = memos[0];

    // Everything below depends only on the memo, so it is fetched in one go: the database
    // is ~260 ms away, and running these one after another made this page take 8-15 s.
    const viewerIsCreator = memo.created_by === currentUserId;
    const [
        budgetItems, attachments, approvals, financeProcessing, allRecipients, routingLogs,
        financePayments, memoVendor, isApproverGroupMember, consultations, replies, isReplyParticipant, auditEvents,
        imprest, buzzStats,
    ] = await Promise.all([
        // Budget items (budget memos)
        query(
            `SELECT bi.*, v.vendor_name, v.is_active AS vendor_is_active
             FROM memo_budget_items bi
             LEFT JOIN inventory_vendor v ON v.vendor_id = bi.vendor_id
             WHERE bi.memo_id = ? ORDER BY bi.id ASC`,
            [memo.id]
        ) as Promise<any[]>,
        // Attachments with uploader details
        query(
            `SELECT a.*, 
                    COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as uploader_name
             FROM attachments a
             LEFT JOIN memo_system_users u ON a.uploaded_by = u.id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE a.memo_id = ?
             ORDER BY a.uploaded_at ASC`,
            [memo.id]
        ) as Promise<any[]>,
        // Approval chain
        query(
            `SELECT a.*, COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as approver_name 
          FROM memo_approvals a 
          JOIN memo_system_users u ON a.approver_id = u.id 
          LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
          WHERE a.memo_id = ? 
          ORDER BY a.step_order ASC`,
            [memo.id]
        ) as Promise<any[]>,
        // Finance-processing record for memos routed to the Accountant
        query(
            `SELECT fp.*, 
                    COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as accountant_name
             FROM memo_finance_processing fp
             JOIN memo_system_users u ON fp.accountant_id = u.id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE fp.memo_id = ?
             LIMIT 1`,
            [memo.id]
        ) as Promise<any[]>,
        // All recipients for the history timeline
        query(
            `SELECT mr.*, COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as recipient_name, u.department
             FROM memo_recipients mr 
             JOIN memo_system_users u ON mr.recipient_id = u.id 
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE mr.memo_id = ?
             ORDER BY FIELD(mr.recipient_type, 'To', 'CC', 'BCC'), u.username ASC`,
            [memo.id]
        ) as Promise<any[]>,
        // Routing adjustment logs (new_value as CHAR so mysql2 returns a parseable string)
        query(
            `SELECT al.id, al.user_id, al.action, al.timestamp,
                    CAST(al.new_value AS CHAR) as new_value,
                    COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) as action_by_name
             FROM audit_logs al
             JOIN memo_system_users u ON al.user_id = u.id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE al.table_name = 'memos' AND al.record_id = ? AND al.action = 'ADJUST_ROUTING'
             ORDER BY al.timestamp DESC`,
            [memo.id]
        ) as Promise<any[]>,
        // Payments made against this memo (part payments each have their own voucher)
        (query(
            `SELECT p.id, p.amount, p.voucher_number, p.payment_note, p.paid_at,
                    COALESCE(p.payee_name, v.vendor_name) AS payee_name
             FROM memo_finance_payments p
             JOIN memo_finance_processing fp ON fp.id = p.processing_id
             LEFT JOIN inventory_vendor v ON v.vendor_id = p.vendor_id
             WHERE fp.memo_id = ? ORDER BY p.paid_at ASC, p.id ASC`,
            [memo.id]
        ) as Promise<any[]>).catch(() => [] as any[]),
        // Older memos named one vendor on the memo itself (now each requisition item has its own)
        memo.vendor_id ? getVendorOption(Number(memo.vendor_id)) : Promise.resolve(null),
        viewerIsCreator ? Promise.resolve(false) : isCurrentUserApproverGroupMember(),
        // Consultation threads
        getConsultations(memo.id),
        // Replies the viewer sent or received; receiving a reply makes them part of the workflow
        getMemoReplies(memo.id),
        isMemoReplyParticipant(memo.id),
        loadMemoAuditTrail(memo.id),
        // Imprest the Accountant marked on this memo, if any
        getImprestForMemo(memo.id),
        // Buzz (reminder) counts for this memo
        loadMemoBuzzStats(memo.id, currentUserId),
    ]);

    const budgetGrandTotal = budgetItems.reduce((acc, item) => acc + (parseFloat(item.total) || 0), 0);
    const creatorInitial = (memo.creator_name && memo.creator_name.length > 0) ? memo.creator_name[0].toUpperCase() : 'U';

    const financeProcessingRecord = financeProcessing[0] || null;

    const financePaidTotal = financePayments.reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0);
    const financeTotalOwed = Number(financeProcessingRecord?.total_amount) || 0;
    const financeBalance = Math.max(financeTotalOwed - financePaidTotal, 0);
    const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // Role resolution
    const isCreator = memo.created_by === currentUserId;
    const currentApproval = approvals.find(a => a.status === 'Pending');
    const isPendingApprover = !isCreator && !!(currentApproval && currentApproval.approver_id === currentUserId);
    const isReviewer = !isCreator && (session.user as any).role?.includes('Reviewer');
    const recipientRecord = allRecipients.find(r => r.recipient_id === currentUserId);
    const isRecipient = !isCreator && !!recipientRecord;
    const isApprover = approvals.some(a => a.approver_id === currentUserId);
    // The viewer's own completed decision in the approval chain, if any.
    const myDecision = approvals.find(a => a.approver_id === currentUserId && a.status !== 'Pending') || null;
    const isCreatorsLineManager = memo.creator_line_manager_id === currentUserId;

    // Edit gate: the creator may edit their own Draft (a plain draft, or one sent back after rejection)
    const rejectedApprovals = approvals.filter(a => a.status === 'Rejected');
    const canEdit = isCreator && memo.status === 'Draft';
    const isRejectedDraft = canEdit && rejectedApprovals.length > 0;

    // Role-specific power: allow ANY pending approver to adjust routing (added approvers, line managers, etc)
    const canAdjustRouting = isPendingApprover;
    const canSendToAccountant = isPendingApprover && isApproverGroupMember;
    // After distribution, a group member who received or approved the memo
    // can still send it to the Accountant if it is not already queued
    const canSendReceivedToAccountant = isApproverGroupMember && memo.status === 'Distributed'
        && !financeProcessingRecord && (isRecipient || myDecision?.status === 'Approved');

    // Fetch data for routing adjustment if authorized
    const [availableUsers, availableManagers] = canAdjustRouting
        ? await Promise.all([getRecipients(), getManagers()])
        : [[], []];

    // canForward: any pending approver, anyone who received a forward or a reply, final recipients
    const isForwardRecipient = consultations.some((c: any) => c.to_user_id === currentUserId);
    // An approver-group member (e.g. VC, Registrar) the memo was forwarded to for input can
    // approve it for payment straight from the consultation thread (enforced again on the server)
    const canSendTaggedToAccountant = isApproverGroupMember && !financeProcessingRecord
        && memo.status !== 'Draft' && memo.status !== 'Archived'
        && consultations.some((c: any) => c.to_user_id === currentUserId && c.type === 'Forward');
    const canForward = isPendingApprover || isForwardRecipient || isRecipient || !!myDecision || isReplyParticipant;

    // Reply (email-style): anyone involved in the memo, once it has been submitted.
    // To defaults to the sender; the creator's own reply defaults to the memo's To list.
    const isConsultationParticipant = consultations.some((c: any) => c.from_user_id === currentUserId || c.to_user_id === currentUserId);
    const canReply = memo.status !== 'Draft'
        && (isCreator || isApprover || isRecipient || isConsultationParticipant || isReplyParticipant);

    // Revise gate: creator may edit content/attachments of a submitted memo once
    // someone has requested input from them or commented to them on it
    const inputRequestsToCreator = isCreator
        ? consultations.filter((c: any) => c.to_user_id === currentUserId && c.from_user_id !== currentUserId)
        : [];
    const canRevise = isCreator && memo.status !== 'Draft' && inputRequestsToCreator.length > 0;

    // Attachment gate: when a user submitted a memo, even after it has reached the final recipient,
    // they can attach documents (fully audited for record purposes). Authorized recipients/approvers can also attach.
    const userRoles: string[] = (session?.user as any)?.role || [];
    const isAdmin = userRoles.includes('Administrator');
    const canAddAttachment = isCreator || isRecipient || isApprover || isAdmin;

    // Imprest: the Imprest Manager (holder) and Finance see it; spending is recorded and reviewed on the imprest page
    const isImprestHolder = !!imprest && imprest.holderId === currentUserId;
    const isFinanceManager = userRoles.includes('Accountant') || isAdmin
        || String(session.user.email || '').toLowerCase().includes('chidi.ojiako');
    const showImprest = !!imprest && (isImprestHolder || canViewFinanceReports(session));

    // Buzz: anyone on the memo's route can remind whoever the memo is waiting on
    const buzzInput = { memo, approvals, finance: financeProcessingRecord, recipients: allRecipients, consultations, viewerId: currentUserId };
    const buzzTargets = buzzTargetViews(computeBuzzTargets(buzzInput), buzzStats);
    const showBuzzTotal = buzzStats.total > 0 && canSendBuzz(buzzInput);

    const toRecipients = allRecipients.filter((r: any) => r.recipient_type === 'To');
    const ccRecipients = allRecipients.filter((r: any) => r.recipient_type === 'CC');
    const bccRecipients = allRecipients.filter((r: any) => r.recipient_type === 'BCC');

    return (
        <div className="space-y-8 pb-20 animate-in fade-in duration-700 font-sans">
            {/* Back to the list, and Previous / Next through it */}
            <MemoPager />

            {/* Top bar: memo subject on the left, actions on the right */}
            <div className="flex items-center justify-between gap-x-4 gap-y-3 flex-wrap">
                {/* Subject */}
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                    <h1 className="min-w-0 break-words text-xl md:text-3xl lg:text-3xl font-medium text-[#0b2a5b] leading-tight font-display tracking-tight">
                        {memo.title}
                    </h1>
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className={cn(
                            "text-[9px] font-black px-2.5 py-1 rounded-lg border uppercase tracking-widest shadow-sm",
                            memo.status === 'Draft' && !isRejectedDraft && "bg-slate-50 border-slate-200 text-slate-400",
                            memo.status === 'Draft' && isRejectedDraft && "bg-amber-50 border-amber-200 text-amber-600",
                            memo.status === 'Line Manager Review' && "bg-amber-50 border border-amber-200 text-amber-700 animate-pulse-subtle",
                            memo.status === 'Reviewer Approval' && "bg-blue-50 border border-blue-200 text-blue-700 animate-pulse-subtle",
                            memo.status === 'Distributed' && "bg-emerald-50 border border-emerald-200 text-emerald-700 shadow-emerald-600/10",
                            memo.status === 'Archived' && "bg-gray-50 border border-gray-200 text-gray-500",
                        )}>
                            {isRejectedDraft ? 'Rejected — Needs Revision' : memo.status}
                        </div>
                        <div className={cn(
                            "text-[9px] font-black px-2.5 py-1 rounded-lg border uppercase tracking-widest shadow-sm",
                            memo.priority === 'High' ? "bg-red-50 border border-red-200 text-red-600" :
                                memo.priority === 'Medium' ? "bg-amber-50 border border-amber-200 text-amber-600" :
                                    "bg-blue-50 border border-blue-200 text-blue-600"
                        )}>
                            {memo.priority} Priority
                        </div>
                        <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">
                            {memo.memo_type}
                        </div>
                        {(showBuzzTotal || buzzStats.toViewer > 0) && (
                            <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg" title="Buzzes are reminders to act on this memo">
                                <BellRing size={11} />
                                {buzzStats.toViewer > 0 ? `You were buzzed ${buzzStats.toViewer}× on this memo` : `Buzzed ${buzzStats.total}×`}
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap ml-auto">
                    <BuzzButton memoId={memo.id} targets={buzzTargets} />
                    {canReply && (
                        <MemoReplyButton
                            memoId={memo.id}
                            memoTitle={memo.title}
                            defaultTo={isCreator
                                ? toRecipients.filter(r => r.recipient_id !== currentUserId).map(r => ({ id: r.recipient_id, name: r.recipient_name, department: r.department }))
                                : [{ id: memo.created_by, name: memo.creator_name, department: memo.department }]}
                        />
                    )}
                    <AuditTrailButton events={auditEvents} referenceNumber={memo.reference_number} />
                    <DownloadPdfButton memoUuid={memo.uuid} />

                    {/* Attach File button — accessible to creator even after reaching final recipient, and stakeholders */}
                    {canAddAttachment && (
                        <AddAttachmentButton
                            memoId={memo.id}
                            memoUuid={memo.uuid}
                            memoTitle={memo.title}
                            memoStatus={memo.status}
                            variant="navbar"
                        />
                    )}

                    {/* Edit & Resubmit button — only for creator of rejected memos */}
                    {canEdit && (
                        <Link
                            href={`/dashboard/memos/${memo.uuid}/edit`}
                            className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-amber-500/30 animate-pulse-subtle"
                        >
                            <Pencil size={13} />
                            {rejectedApprovals.length > 0 ? <>Edit &amp; Resubmit</> : 'Edit Draft'}
                        </Link>
                    )}

                    {/* Edit Memo button — for the creator once input has been requested */}
                    {canRevise && (
                        <Link
                            href={`/dashboard/memos/${memo.uuid}/revise`}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-blue-500/30"
                        >
                            <Pencil size={13} />
                            Edit Memo
                        </Link>
                    )}
                </div>
            </div>
            {financeProcessingRecord && (
                <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                                <Wallet size={16} />
                            </div>
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Finance Processing</p>
                                <p className="text-sm font-black text-[#0b2a5b]">Accountant Queue Status</p>
                            </div>
                        </div>
                        <span className={cn(
                            "text-[9px] font-black px-2.5 py-1 rounded-full border uppercase tracking-widest shadow-sm",
                            financeProcessingRecord.status === 'Processed' ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : financeProcessingRecord.status === 'Rejected' ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : financeProcessingRecord.status === 'In Progress' ? 'bg-blue-50 border-blue-200 text-blue-700'
                                : financeProcessingRecord.status === 'Partially Paid' ? 'bg-violet-50 border-violet-200 text-violet-700'
                                : 'bg-amber-50 border-amber-200 text-amber-700'
                        )}>{financeProcessingRecord.status}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 px-5 py-4">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Accountant</p>
                            <p className="text-sm font-bold text-slate-700 mt-1">{financeProcessingRecord.accountant_name}</p>
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Voucher Number</p>
                            <p className="text-sm font-bold text-slate-700 mt-1">{financeProcessingRecord.voucher_number || 'Not assigned yet'}</p>
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Beneficiary Account</p>
                            {financeProcessingRecord.account_number ? (
                                <div className="mt-1">
                                    <p className="text-sm font-bold text-slate-700 break-words">{financeProcessingRecord.account_name}</p>
                                    <p className="text-xs font-bold text-slate-500 break-words">
                                        {financeProcessingRecord.bank_name} · <span className="font-mono">{financeProcessingRecord.account_number}</span>
                                    </p>
                                </div>
                            ) : (
                                <p className="text-sm font-bold text-slate-700 mt-1">Not provided yet</p>
                            )}
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Processing Notes</p>
                            <p className="text-sm font-bold text-slate-700 mt-1">{financeProcessingRecord.processing_notes || 'No notes recorded yet'}</p>
                        </div>
                    </div>

                    {(financeProcessingRecord.payee_name || financeTotalOwed > 0) && (
                        <div className="px-5 pb-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Payee</p>
                                <p className="text-sm font-bold text-slate-800 mt-1 break-words">{financeProcessingRecord.payee_name || 'Not provided yet'}</p>
                                {financeProcessingRecord.payee_address && (
                                    <p className="text-xs font-medium text-slate-500 mt-0.5 break-words whitespace-pre-line">{financeProcessingRecord.payee_address}</p>
                                )}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                                    <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">Total owed</p>
                                    <p className="text-xs sm:text-sm font-black text-slate-800 mt-1 break-all">{formatNGN(financeTotalOwed)}</p>
                                </div>
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
                                    <p className="text-[9px] font-black uppercase tracking-wider text-emerald-600">Paid</p>
                                    <p className="text-xs sm:text-sm font-black text-emerald-700 mt-1 break-all">{formatNGN(financePaidTotal)}</p>
                                </div>
                                <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-3">
                                    <p className="text-[9px] font-black uppercase tracking-wider text-violet-600">Balance</p>
                                    <p className="text-xs sm:text-sm font-black text-violet-700 mt-1 break-all">{formatNGN(financeBalance)}</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {financePayments.length > 0 && (
                        <div className="px-5 pb-5">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Payments</p>
                            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                                {financePayments.map((p: any) => (
                                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                                        <div className="min-w-0">
                                            <p className="text-sm font-black text-slate-800">{formatNGN(Number(p.amount))}</p>
                                            <p className="text-[11px] text-slate-400 font-medium">
                                                {p.payee_name ? `${p.payee_name} · ` : ''}{formatDate(p.paid_at)}{p.payment_note ? ` · ${p.payment_note}` : ''}
                                            </p>
                                        </div>
                                        <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5">{p.voucher_number}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            )}

            {showImprest && imprest && (
                <ImprestPanel imprest={imprest} isHolder={isImprestHolder} canReview={isFinanceManager} />
            )}

            {/* Rejection banner — only visible to creator when memo needs editing */}
            {isRejectedDraft && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden shadow-sm animate-in fade-in duration-500">
                    <div className="px-5 py-4 border-b border-amber-100 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                                <AlertTriangle size={15} />
                            </div>
                            <div>
                                <p className="text-[10px] font-black text-amber-700 uppercase tracking-[0.18em]">Action Required — Revision Needed</p>
                                <p className="text-[11px] text-amber-500 font-medium mt-0.5">Your memo was rejected. Review the reason(s) below and edit before resubmitting.</p>
                            </div>
                        </div>
                        <Link
                            href={`/dashboard/memos/${memo.uuid}/edit`}
                            className="shrink-0 flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md shadow-amber-500/20"
                        >
                            <Pencil size={12} />
                            Edit Memo
                        </Link>
                    </div>
                    <div className="divide-y divide-amber-100">
                        {rejectedApprovals.map((a: any) => (
                            <div key={a.id} className="px-5 py-3 flex items-start gap-3">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-2 shrink-0" />
                                <div>
                                    <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest">{a.approver_name}</p>
                                    {a.comments
                                        ? <CommentContent value={a.comments} className="text-sm text-amber-900 font-medium leading-relaxed mt-0.5" />
                                        : <p className="text-sm text-amber-900 font-medium leading-relaxed mt-0.5">No reason provided</p>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Input requested banner — creator can revise content/attachments */}
            {canRevise && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl px-5 py-4 flex items-center justify-between gap-3 shadow-sm animate-in fade-in duration-500">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                            <AlertTriangle size={15} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black text-blue-700 uppercase tracking-[0.18em]">Input Requested</p>
                            <p className="text-[11px] text-blue-500 font-medium mt-0.5">
                                {inputRequestsToCreator[inputRequestsToCreator.length - 1].from_name} has requested your input. You can edit the memo content and attachments.
                            </p>
                        </div>
                    </div>
                    <Link
                        href={`/dashboard/memos/${memo.uuid}/revise`}
                        className="shrink-0 flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md shadow-blue-500/20"
                    >
                        <Pencil size={12} />
                        Edit Memo
                    </Link>
                </div>
            )}

            {/* Routing Adjustment Notifications — compact inline style */}
            {routingLogs.length > 0 && isCreator && (
                <div className="border border-amber-200 bg-amber-50 rounded-xl px-4 py-3 space-y-2">
                    <div className="flex items-center gap-2">
                        <Users size={13} className="text-amber-500 shrink-0" />
                        <span className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Routing Update(s)</span>
                    </div>
                    {routingLogs.slice(0, 3).map((log: any) => {
                        let d: Record<string, any> = {};
                        try {
                            const raw = log.new_value;
                            if (raw !== null && raw !== undefined) {
                                d = typeof raw === 'string' ? JSON.parse(raw) : raw;
                            }
                        } catch (e) { d = {}; }

                        const actor = log.action_by_name || 'Your line manager';
                        const oldR = (d.oldRecipients || '').trim();
                        const newR = (d.newRecipients || '').trim();
                        const approver = (d.addedApprovers || '').trim();

                        let sentence = `${actor} adjusted this memo's routing.`;
                        if (oldR && newR && oldR !== newR) sentence = `${actor} changed recipient from "${oldR}" → "${newR}".`;
                        else if ((d.addedRecipients || '').trim()) sentence = `${actor} added "${(d.addedRecipients || '').trim()}" as recipient.`;
                        else if ((d.removedRecipients || '').trim()) sentence = `${actor} removed "${(d.removedRecipients || '').trim()}" from distribution.`;
                        if (approver) sentence += ` Added "${approver}" as approver.`;

                        return (
                            <div key={log.id} className="flex items-start gap-2">
                                <span className="w-1 h-1 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                                <p className="text-[11px] font-medium text-amber-900 leading-snug">{sentence}</p>
                            </div>
                        );
                    })}
                    {routingLogs.length > 3 && (
                        <p className="text-[9px] font-black text-amber-500 uppercase">+{routingLogs.length - 3} more in audit trail</p>
                    )}
                </div>
            )}

            {/* ─── LINE MANAGER / REVIEWER VIEW: Approval actions ─── */}
            {isPendingApprover && (
                isReviewer ? (
                    <ReviewerDecisionPanel
                        memoId={memo.id}
                        approvalId={currentApproval.id}
                        memoTitle={memo.title}
                        memoUuid={memo.uuid}
                        currentUserId={currentUserId}
                        currentUserName={(session.user as any).name || ''}
                        consultations={consultations}
                        canForward={canForward}
                        canAdjustRouting={canAdjustRouting}
                        initialRecipients={allRecipients.map(r => ({ id: r.recipient_id, username: r.recipient_name, department: r.department }))}
                        initialApprovers={approvals.map(a => ({ id: a.approver_id, username: a.approver_name, department: a.department }))}
                        availableUsers={availableUsers}
                        availableManagers={availableManagers}
                        canSendToAccountant={canSendToAccountant}
                        requestedAmount={budgetGrandTotal}
                    />
                ) : (
                    <div className="bg-[#0b2a5b] border border-blue-900 rounded-2xl p-5 md:p-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-5 shadow-xl relative overflow-hidden group">
                        <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 group-hover:scale-110 transition-transform"></div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4 relative z-10 w-full lg:w-auto">
                            <div className="flex items-center gap-4 text-white">
                                <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-blue-400 border border-white/10 shrink-0">
                                    <ShieldCheck size={24} />
                                </div>
                                <div className="space-y-1">
                                    <h3 className="text-base md:text-lg font-medium font-display tracking-tight">Administrative Review</h3>
                                    <p className="text-blue-100/70 font-medium text-[11px]">Verification required for internal routing.</p>
                                </div>
                            </div>

                            {/* Forward for Input — right next to title */}
                            {canForward && (
                                <ConsultationThread
                                    memoId={memo.id}
                                    memoUuid={memo.uuid}
                                    currentUserId={currentUserId}
                                    currentUserName={(session.user as any).name || ''}
                                    consultations={consultations}
                                    canForward={canForward}
                                    buttonOnly
                                />
                            )}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 relative z-10 w-full lg:w-auto">
                            {canAdjustRouting && (
                                <LineManagerRoutingAdjustment
                                    memoId={memo.id}
                                    initialRecipients={allRecipients.map(r => ({ id: r.recipient_id, username: r.recipient_name, department: r.department }))}
                                    initialApprovers={approvals.map(a => ({ id: a.approver_id, username: a.approver_name, department: a.department }))}
                                    availableUsers={availableUsers}
                                    availableManagers={availableManagers}
                                />
                            )}
                            <ApprovalButtons memoId={memo.id} approvalId={currentApproval.id} canSendToAccountant={canSendToAccountant} memoTitle={memo.title} requestedAmount={budgetGrandTotal} />
                        </div>
                    </div>
                )
            )}

            {/* ─── AFTER DISTRIBUTION ───
                An approver who already decided sees their outcome and can only
                forward; a plain recipient acknowledges receipt and can forward. */}
            {!isCreator && memo.status === 'Distributed' && (myDecision || isRecipient) && (
                myDecision ? (
                    <div className="bg-[#0b2a5b] border border-blue-900 rounded-2xl p-5 md:p-6 flex flex-col gap-5 shadow-xl relative overflow-hidden group">
                        {isRecipient && <MarkAsRead memoId={memo.id} />}
                        <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 group-hover:scale-110 transition-transform"></div>
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 relative z-10 w-full">
                            <div className="flex items-center gap-4 text-white">
                                <div className={cn(
                                    "w-12 h-12 rounded-xl flex items-center justify-center border border-white/10 shrink-0 bg-white/10",
                                    myDecision.status === 'Approved' ? "text-emerald-300" : "text-red-300"
                                )}>
                                    {myDecision.status === 'Approved' ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
                                </div>
                                <div className="space-y-1">
                                    <h3 className="text-base md:text-lg font-medium font-display tracking-tight">
                                        You {myDecision.status.toLowerCase()} this memo
                                    </h3>
                                    <p className="text-blue-100/70 font-medium text-[11px]">
                                        Decision recorded{myDecision.processed_at ? ` on ${formatDate(myDecision.processed_at)}` : ''}. The memo has been distributed; forward it if further input is needed.
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                            {canSendReceivedToAccountant && <SendToAccountantButton memoId={memo.id} memoTitle={memo.title} requestedAmount={budgetGrandTotal} />}
                            {canForward && (
                                <ConsultationThread
                                    memoId={memo.id}
                                    memoUuid={memo.uuid}
                                    currentUserId={currentUserId}
                                    currentUserName={(session.user as any).name || ''}
                                    consultations={consultations}
                                    canForward={canForward}
                                    buttonOnly
                                />
                            )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="bg-emerald-600 border border-emerald-700 rounded-2xl p-5 md:p-6 flex flex-col gap-5 shadow-xl relative overflow-hidden group">
                        <MarkAsRead memoId={memo.id} />
                        <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 group-hover:scale-110 transition-transform"></div>
                        <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-5">
                            <div className="flex items-center gap-4 md:gap-6 text-white relative z-10">
                                <div className="w-12 h-12 md:w-16 md:h-16 rounded-xl md:rounded-2xl bg-white/10 flex items-center justify-center text-emerald-200 border border-white/10 shrink-0">
                                    <CheckCircle2 size={24} className="md:hidden" /><CheckCircle2 size={32} className="hidden md:block" />
                                </div>
                                <div className="space-y-1">
                                    <h3 className="text-base md:text-xl font-medium font-display">Institutional Send</h3>
                                    <p className="text-emerald-50/70 font-medium text-xs md:text-sm">
                                        {recipientRecord?.acknowledged_at
                                            ? 'Thank you — your acknowledgment has been recorded.'
                                            : 'Please acknowledge receipt of this communication.'}
                                    </p>
                                </div>
                            </div>

                            <div className="relative z-10 flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-3">
                                <AcknowledgeButton
                                    memoId={memo.id}
                                    decision={recipientRecord?.decision || null}
                                    acknowledgedAt={recipientRecord?.acknowledged_at || null}
                                />
                                {canSendReceivedToAccountant && <SendToAccountantButton memoId={memo.id} memoTitle={memo.title} requestedAmount={budgetGrandTotal} />}
                                {canForward && (
                                    <ConsultationThread
                                        memoId={memo.id}
                                        memoUuid={memo.uuid}
                                        currentUserId={currentUserId}
                                        currentUserName={(session.user as any).name || ''}
                                        consultations={consultations}
                                        canForward={canForward}
                                        buttonOnly
                                    />
                                )}
                            </div>
                        </div>
                    </div>
                )
            )}

            {/* Main Content & Shared Components */}
            <div className="min-w-0">
                <div className="space-y-8">
                    {/* Gmail-Style Email Reader Card */}
                    <div className="bg-white border border-slate-200 rounded-[2rem] p-6 md:p-8 shadow-sm space-y-6">
                        {/* Senders Header row */}
                        <div className="flex items-start gap-4 justify-between flex-wrap">
                            <div className="flex items-start gap-4">
                                <div className="w-10 h-10 rounded-full bg-[#0b2a5b] text-white flex items-center justify-center font-black text-sm shadow-md shadow-blue-600/10 shrink-0">
                                    {creatorInitial}
                                </div>
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-xs font-black text-slate-800">{memo.creator_name}</span>
                                        <span className="text-[10px] text-slate-400 font-medium font-mono">
                                            &lt;{memo.creator_email || `${memo.creator_name.toLowerCase().replace(/\s+/g, '')}@cua.edu.ng`}&gt;
                                        </span>
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-medium leading-relaxed">
                                        <span className="font-bold text-slate-400 uppercase tracking-widest text-[8px] mr-1">To:</span>
                                        {toRecipients.map(r => r.recipient_name).join(', ')}
                                        {ccRecipients.length > 0 && (
                                            <span className="block mt-0.5">
                                                <span className="font-bold text-slate-400 uppercase tracking-widest text-[8px] mr-1">Cc:</span>
                                                {ccRecipients.map(r => r.recipient_name).join(', ')}
                                            </span>
                                        )}
                                        {bccRecipients.length > 0 && (
                                            <span className="block mt-0.5">
                                                <span className="font-bold text-slate-400 uppercase tracking-widest text-[8px] mr-1">Bcc:</span>
                                                {bccRecipients.map(r => r.recipient_name).join(', ')}
                                            </span>
                                        )}
                                        <span className="block mt-1.5 text-[9px] font-black text-blue-600 uppercase tracking-widest">
                                            Department: {memo.department}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="text-right shrink-0">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                                    {formatDate(memo.created_at)}
                                </span>
                            </div>
                        </div>

                        {/* Divider */}
                        <div className="h-px bg-slate-100 w-full"></div>

                        {/* Rich Content Statement Body */}
                        <div className="py-2">
                            <div
                                className="memo-content text-lg text-slate-800 font-sans"
                                dangerouslySetInnerHTML={{ __html: memo.content }}
                            />
                        </div>

                        {memoVendor && budgetItems.length === 0 && (
                            <div className="mt-6 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                                <div className="w-8 h-8 rounded-lg bg-[#0b2a5b] text-white flex items-center justify-center shrink-0">
                                    <Building2 size={15} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Vendor</p>
                                    <p className="text-sm font-black text-[#0b2a5b] break-words">
                                        {memoVendor.name}
                                        {!memoVendor.isActive && <span className="ml-2 text-[9px] font-black uppercase tracking-widest text-slate-400">(deactivated)</span>}
                                    </p>
                                    {(memoVendor.email || memoVendor.phone || memoVendor.address) && (
                                        <p className="text-[11px] font-medium text-slate-500 break-words">
                                            {[memoVendor.email, memoVendor.phone, memoVendor.address].filter(Boolean).join(' · ')}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Unified Budget Details Section (if applicable) */}
                        {budgetItems.length > 0 && (
                            <div className="mt-8 pt-8 border-t border-slate-100 space-y-6">
                                <h4 className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Financial Breakdown</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-900/10">
                                            <Calendar size={16} />
                                        </div>
                                        <div className="overflow-hidden">
                                            <p className="text-[8px] font-black text-emerald-600 uppercase tracking-widest leading-none mb-1">Fiscal Year</p>
                                            <p className="text-xs font-black text-slate-900 uppercase truncate">{memo.fiscal_year_name || memo.year_id}</p>
                                        </div>
                                    </div>
                                    <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-900/10">
                                            <Tag size={16} />
                                        </div>
                                        <div className="overflow-hidden">
                                            <p className="text-[8px] font-black text-emerald-600 uppercase tracking-widest leading-none mb-1">Category</p>
                                            <p className="text-xs font-black text-slate-900 uppercase truncate">
                                                {memo.budget_category === 'Others' ? memo.other_category : memo.budget_category}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="bg-[#0b2a5b] border border-blue-900 rounded-xl p-3 flex items-center gap-3 shadow-xl shadow-blue-900/10">
                                        <div className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center">
                                            <span className="text-[10px] font-black">₦</span>
                                        </div>
                                        <div className="overflow-hidden">
                                            <p className="text-[8px] font-black text-blue-300 uppercase tracking-widest leading-none mb-1">Total Commitments</p>
                                            <p className="text-xs font-black text-white truncate">₦{budgetGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm overflow-hidden">
                                    <div className="hidden lg:block print:block overflow-x-auto">
                                        <table className="w-full text-left">
                                            <thead>
                                                <tr className="border-b border-slate-100">
                                                    <th className="pb-4 text-[9px] font-black text-[#0b2a5b] uppercase tracking-widest">Line Item</th>
                                                    <th className="pb-4 pr-4 text-[9px] font-black text-[#0b2a5b] uppercase tracking-widest">Vendor</th>
                                                    <th className="pb-4 text-[9px] font-black text-[#0b2a5b] uppercase tracking-widest text-center">Qty</th>
                                                    <th className="pb-4 text-[9px] font-black text-[#0b2a5b] uppercase tracking-widest text-right">Unit (₦)</th>
                                                    <th className="pb-4 text-[9px] font-black text-[#0b2a5b] uppercase tracking-widest text-right">Subtotal (₦)</th>
                                                    <th className="pb-4 text-[9px] font-black text-[#0b2a5b] uppercase tracking-widest text-center">Doc</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-50">
                                                {budgetItems.map((item, idx) => {
                                                    const match = (item.description || '').match(/^\[(.*?)\]\s*(.*)$/);
                                                    const itemCat = match ? match[1] : null;
                                                    const itemDesc = match ? match[2] : item.description;

                                                    return (
                                                        <tr key={idx} className="group">
                                                            <td className="py-4 pr-4">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <p className="text-xs font-black text-slate-900 uppercase">{item.name}</p>
                                                                    {itemCat && (
                                                                        <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-100">
                                                                            {itemCat}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {itemDesc && <p className="text-[9px] text-slate-400 font-bold mt-1 max-w-sm">{itemDesc}</p>}
                                                            </td>
                                                            <td className="py-4 pr-4 text-xs font-bold text-slate-700">
                                                                {item.vendor_name ? (
                                                                    <span className="inline-flex items-center gap-1.5">
                                                                        <Building2 size={12} className="text-slate-400 shrink-0" />
                                                                        {item.vendor_name}
                                                                        {Number(item.vendor_is_active) === 0 && <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">(deactivated)</span>}
                                                                    </span>
                                                                ) : <span className="text-slate-300">—</span>}
                                                            </td>
                                                            <td className="py-4 text-xs font-bold text-slate-600 text-center">{item.quantity}</td>
                                                            <td className="py-4 text-xs font-bold text-slate-600 text-right">₦{parseFloat(item.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                                                            <td className="py-4 text-xs font-black text-[#0b2a5b] text-right">₦{parseFloat(item.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                                                        <td className="py-4 text-center">
                                                            {item.attachment_path ? (
                                                                <a 
                                                                    href={item.attachment_path} 
                                                                    target="_blank" 
                                                                    rel="noopener noreferrer"
                                                                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-blue-100 transition-colors border border-blue-100"
                                                                >
                                                                    <Paperclip size={12} />
                                                                    View
                                                                </a>
                                                            ) : (
                                                                <span className="text-[8px] text-slate-300 font-black uppercase tracking-widest">None</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    );
                                                })}
                                            </tbody>
                                            <tfoot>
                                                <tr className="border-t border-slate-100 bg-slate-50/50">
                                                    <td colSpan={4} className="py-4 pl-4 text-[10px] font-black text-[#0b2a5b] uppercase tracking-widest text-right">Aggregate Total</td>
                                                    <td colSpan={2} className="py-4 pr-4 text-sm font-black text-emerald-600 text-right">₦{budgetGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </div>

                                    {/* Phones and tablets: one card per line item */}
                                    <MobileCardList className="-m-4">
                                        {budgetItems.map((item, idx) => {
                                            const match = (item.description || '').match(/^\[(.*?)\]\s*(.*)$/);
                                            const itemCat = match ? match[1] : null;
                                            const itemDesc = match ? match[2] : item.description;
                                            const money = (v: any) => `₦${parseFloat(v).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
                                            return (
                                                <MobileCard
                                                    key={idx}
                                                    title={item.name}
                                                    subtitle={itemDesc || undefined}
                                                    badge={itemCat ? (
                                                        <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-100">{itemCat}</span>
                                                    ) : undefined}
                                                    fields={[
                                                        ...(item.vendor_name ? [{ label: 'Vendor', value: `${item.vendor_name}${Number(item.vendor_is_active) === 0 ? ' (deactivated)' : ''}`, wide: true }] : []),
                                                        { label: 'Qty × unit', value: `${item.quantity} × ${money(item.amount)}` },
                                                        { label: 'Subtotal', value: money(item.total), tone: 'strong' as const, numeric: true },
                                                    ]}
                                                    footer={item.attachment_path ? (
                                                        <a
                                                            href={item.attachment_path}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-widest border border-blue-100"
                                                        >
                                                            <Paperclip size={12} />
                                                            View document
                                                        </a>
                                                    ) : undefined}
                                                />
                                            );
                                        })}
                                        <MobileCard
                                            highlight
                                            title="Aggregate total"
                                            badge={<span className="text-sm font-black text-emerald-600">₦{budgetGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>}
                                        />
                                    </MobileCardList>
                                </div>
                            </div>
                        )}

                        {/* Attachments Section inside Main Memo Card */}
                        {(attachments.length > 0 || canAddAttachment) && (
                            <div className="mt-8 pt-8 border-t border-slate-100 space-y-4">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <h4 className="text-[10px] font-black text-blue-600 uppercase tracking-widest flex items-center gap-2.5">
                                        <Paperclip size={14} className="text-blue-500" />
                                        Accompanying Documents {attachments.length > 0 && `(${attachments.length})`}
                                    </h4>
                                    {canAddAttachment && (
                                        <AddAttachmentButton
                                            memoId={memo.id}
                                            memoUuid={memo.uuid}
                                            memoTitle={memo.title}
                                            memoStatus={memo.status}
                                            variant="primary"
                                        />
                                    )}
                                </div>

                                {attachments.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {attachments.map((file: any) => (
                                            <DocumentPreviewModal 
                                                key={file.id}
                                                fileUrl={file.file_path}
                                                fileName={file.file_name}
                                                fileType={file.file_type}
                                                fileSize={file.file_size}
                                                uploaderName={file.uploader_name}
                                                uploadedAt={file.uploaded_at}
                                                reason={file.reason}
                                            />
                                        ))}
                                    </div>
                                ) : (
                                    <div className="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-6 text-center">
                                        <p className="text-xs text-slate-500 font-medium">No documents attached yet.</p>
                                        <p className="text-[11px] text-slate-400 mt-1">You can attach supporting documents, receipts, invoices, or delivery proofs to this memo.</p>
                                        {canAddAttachment && (
                                            <div className="mt-2">
                                                <AddAttachmentButton
                                                    memoId={memo.id}
                                                    memoUuid={memo.uuid}
                                                    memoTitle={memo.title}
                                                    memoStatus={memo.status}
                                                    variant="empty"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Email-style replies the viewer sent or received */}
                    {replies.length > 0 && (
                        <MemoRepliesThread
                            memoId={memo.id}
                            memoTitle={memo.title}
                            replies={replies}
                            currentUserId={currentUserId}
                        />
                    )}

                    {/* Consultation Thread — read-only view below main card */}
                    {consultations.length > 0 && (
                        <ConsultationThread
                            memoId={memo.id}
                            memoUuid={memo.uuid}
                            currentUserId={currentUserId}
                            currentUserName={(session.user as any).name || ''}
                            consultations={consultations}
                            canForward={isForwardRecipient}
                            buttonOnly={false}
                            sendToAccountant={canSendTaggedToAccountant ? { memoTitle: memo.title, requestedAmount: budgetGrandTotal } : null}
                        />
                    )}

                </div>

            </div>
        </div>
    );
}
