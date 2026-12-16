// Buzzes: reminders sent to the person a memo is waiting on.
// Server only. The rules live here, in a plain module, so they can't be called from the
// browser with someone else's id. The actions in buzz.ts check the session and call these.
//
// Who may buzz: anyone on the memo's route: the creator, its approvers, its recipients
// (To / CC / BCC), people it was forwarded to or from, and the Accountant processing it.
// Who can be buzzed (the memo's "next actors", never the sender):
//   Approval         the approver whose step is Pending, while the memo is under review
//   Accountant       the Accountant, while payment is Pending Processing / In Progress / Partially Paid
//   Acknowledgement  To-recipients of a distributed memo who haven't acknowledged it yet
//   Consultation     people the memo was forwarded to for input who haven't responded yet
import { query } from './db';
import { BUZZ_COOLDOWN_SECONDS, type BuzzStage, type BuzzTarget, type BuzzTargetView } from './buzz-shared';

export type { BuzzStage, BuzzTarget, BuzzTargetView };

// DB rows are untyped mysql2 results
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const PERSON = (alias: string, hs: string) =>
    `COALESCE(CONCAT(${hs}.FirstName, ' ', IFNULL(CONCAT(${hs}.MiddleName, ' '), ''), ${hs}.Surname), ${alias}.username)`;

const OPEN_FINANCE = ['Pending Processing', 'In Progress', 'Partially Paid'];
const UNDER_REVIEW = ['Line Manager Review', 'Reviewer Approval'];

export interface BuzzTargetInput {
    memo: { created_by: number; status: string; memo_type: string };
    /** memo_approvals rows with approver_id, status, approver_name */
    approvals: Row[];
    /** the memo_finance_processing row with accountant_id, status, accountant_name; or null */
    finance: Row | null;
    /** memo_recipients rows with recipient_id, recipient_type, acknowledged_at, recipient_name */
    recipients: Row[];
    /** memo_consultations rows with id, parent_id, type, from_user_id, to_user_id, to_name */
    consultations: Row[];
    viewerId: number;
}

/** Can this person send buzzes on the memo? Anyone on its route can. */
export function canSendBuzz({ memo, approvals, finance, recipients, consultations, viewerId }: BuzzTargetInput) {
    if (memo.status === 'Draft') return false;
    const is = (id: unknown) => Number(id) === viewerId;
    return is(memo.created_by)
        || approvals.some(a => is(a.approver_id))
        || recipients.some(r => is(r.recipient_id))
        || consultations.some(c => is(c.from_user_id) || is(c.to_user_id))
        || (!!finance && is(finance.accountant_id));
}

/** The people the memo is waiting on right now, that this viewer may buzz. */
export function computeBuzzTargets(input: BuzzTargetInput): BuzzTarget[] {
    const { memo, approvals, finance, recipients, consultations, viewerId } = input;
    if (!canSendBuzz(input)) return [];

    const targets = new Map<number, BuzzTarget>();
    const add = (userId: unknown, name: unknown, stage: BuzzStage) => {
        const id = Number(userId);
        if (!id || id === viewerId || targets.has(id)) return;
        targets.set(id, { userId: id, name: String(name || 'Unknown user'), stage });
    };

    if (UNDER_REVIEW.includes(memo.status)) {
        const pending = approvals.find(a => a.status === 'Pending');
        if (pending) add(pending.approver_id, pending.approver_name, 'Approval');
    }

    if (finance && OPEN_FINANCE.includes(finance.status)) {
        add(finance.accountant_id, finance.accountant_name, 'Accountant');
    }

    // Once distributed, the main (To) recipients are expected to acknowledge it; CC/BCC are not
    if (memo.status === 'Distributed') {
        for (const r of recipients) {
            if (r.recipient_type === 'To' && !r.acknowledged_at) add(r.recipient_id, r.recipient_name, 'Acknowledgement');
        }
    }

    // A forward is answered once its recipient replies (or passes it on) under it
    if (memo.status !== 'Draft' && memo.status !== 'Archived') {
        for (const f of consultations) {
            if (f.type !== 'Forward') continue;
            const answered = consultations.some(c => Number(c.parent_id) === Number(f.id) && Number(c.from_user_id) === Number(f.to_user_id));
            if (!answered) add(f.to_user_id, f.to_name, 'Consultation');
        }
    }

    return [...targets.values()];
}

/** Loads what computeBuzzTargets needs straight from the database (used when sending). */
export async function loadBuzzTargets(memoId: number, viewerId: number) {
    const memos = await query('SELECT id, uuid, title, created_by, status, memo_type FROM memos WHERE id = ?', [memoId]) as Row[];
    const memo = memos[0];
    if (!memo) return { memo: null, targets: [] as BuzzTarget[] };

    const [approvals, finance, recipients, consultations] = await Promise.all([
        query(
            `SELECT a.approver_id, a.status, ${PERSON('u', 'hs')} AS approver_name
             FROM memo_approvals a JOIN memo_system_users u ON u.id = a.approver_id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE a.memo_id = ? ORDER BY a.step_order ASC`,
            [memoId]
        ) as Promise<Row[]>,
        (query(
            `SELECT fp.accountant_id, fp.status, ${PERSON('u', 'hs')} AS accountant_name
             FROM memo_finance_processing fp JOIN memo_system_users u ON u.id = fp.accountant_id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE fp.memo_id = ? LIMIT 1`,
            [memoId]
        ) as Promise<Row[]>).catch(() => [] as Row[]),
        query(
            `SELECT mr.recipient_id, mr.recipient_type, mr.acknowledged_at, ${PERSON('u', 'hs')} AS recipient_name
             FROM memo_recipients mr JOIN memo_system_users u ON u.id = mr.recipient_id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE mr.memo_id = ?`,
            [memoId]
        ) as Promise<Row[]>,
        (query(
            `SELECT mc.id, mc.parent_id, mc.type, mc.from_user_id, mc.to_user_id, ${PERSON('tu', 'ths')} AS to_name
             FROM memo_consultations mc JOIN memo_system_users tu ON tu.id = mc.to_user_id
             LEFT JOIN hr_staff ths ON tu.staff_id = ths.StaffID
             WHERE mc.memo_id = ?`,
            [memoId]
        ) as Promise<Row[]>).catch(() => [] as Row[]),
    ]);

    const targets = computeBuzzTargets({ memo: memo as BuzzTargetInput['memo'], approvals, finance: finance[0] || null, recipients, consultations, viewerId });
    return { memo, targets };
}

export interface MemoBuzzStats {
    /** buzzes on this memo, from anyone to anyone */
    total: number;
    /** buzzes on this memo sent to the viewer */
    toViewer: number;
    /** per person buzzed: how many times (by anyone), and seconds since the viewer last buzzed them */
    byTarget: Record<number, { count: number; viewerSecondsAgo: number | null }>;
}

const EMPTY_STATS: MemoBuzzStats = { total: 0, toViewer: 0, byTarget: {} };

/** Buzz counts for the memo page. One query; empty if the buzz table isn't set up yet. */
export async function loadMemoBuzzStats(memoId: number, viewerId: number): Promise<MemoBuzzStats> {
    try {
        // Ages are worked out by the database so the server's time zone doesn't matter
        const rows = await query(
            `SELECT to_user_id, COUNT(*) AS n,
                    TIMESTAMPDIFF(SECOND, MAX(CASE WHEN from_user_id = ? THEN created_at END), NOW()) AS viewer_seconds_ago
             FROM memo_buzzes WHERE memo_id = ? GROUP BY to_user_id`,
            [viewerId, memoId]
        ) as Row[];
        const stats: MemoBuzzStats = { total: 0, toViewer: 0, byTarget: {} };
        for (const r of rows) {
            const id = Number(r.to_user_id);
            const n = Number(r.n) || 0;
            stats.total += n;
            if (id === viewerId) stats.toViewer = n;
            stats.byTarget[id] = { count: n, viewerSecondsAgo: r.viewer_seconds_ago == null ? null : Number(r.viewer_seconds_ago) };
        }
        return stats;
    } catch (error) {
        if ((error as { code?: string })?.code !== 'ER_NO_SUCH_TABLE') console.error('[buzz] Could not load buzz counts:', error);
        return EMPTY_STATS;
    }
}

export function buzzTargetViews(targets: BuzzTarget[], stats: MemoBuzzStats): BuzzTargetView[] {
    return targets.map(t => {
        const s = stats.byTarget[t.userId];
        const ago = s?.viewerSecondsAgo;
        return {
            ...t,
            count: s?.count || 0,
            waitSeconds: ago == null ? 0 : Math.max(0, BUZZ_COOLDOWN_SECONDS - ago),
        };
    });
}
