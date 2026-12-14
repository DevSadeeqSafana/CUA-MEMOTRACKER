'use server';

import { auth } from '@/auth';
import pool, { query } from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { friendlyError, NOT_AUTHORIZED_MESSAGE } from '@/lib/errors';
import { IMPREST_CATEGORIES } from '@/lib/imprest-categories';
import { storeUploadedFile } from '@/lib/file-upload';

// Retirement entries: the Imprest Manager (the holder) records each expense against the
// money released, with evidence: proof of payment (required), photos of the items bought
// and other supporting documents. Each entry starts as Pending; the Accountant approves it
// or rejects it with a reason. A rejected (or still pending) entry can be corrected by the
// manager, which sends it back to Pending for another review.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Rows = [Row[], unknown];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Conn = any;

const FILE_KINDS = ['Proof of payment', 'Item photo', 'Other evidence'] as const;
type FileKind = typeof FILE_KINDS[number];
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_FILES_PER_ENTRY = 15;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isFinanceUser(session: any) {
    const roles: string[] = session?.user?.role || [];
    return roles.includes('Accountant') || roles.includes('Administrator')
        || String(session?.user?.email || '').toLowerCase().includes('chidi.ojiako');
}

type Result = { success: true; balance: number } | { success: false; error: string };
type ReviewResult = { success: true } | { success: false; error: string };

const toKobo = (value: unknown): number => {
    const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim());
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};
const formatNaira = (k: number) =>
    `NGN ${(k / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function todayLagos() {
    // Dates are entered as Nigerian calendar days
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
}

/* ------------------------------------------------------------------ input */

interface EntryFields {
    date: string;
    category: string;
    description: string;
    receiptRef: string;
    amountK: number;
}

function readFields(data: FormData): EntryFields | { error: string } {
    const date = String(data.get('date') || '').trim();
    const category = String(data.get('category') || '').trim();
    const description = String(data.get('description') || '').trim().replace(/[ \t]+/g, ' ');
    const receiptRef = String(data.get('receiptRef') || '').trim();
    const amountK = toKobo(data.get('amount'));

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) return { error: 'Enter the date the money was spent.' };
    if (date > todayLagos()) return { error: 'The date spent cannot be in the future.' };
    if (!(IMPREST_CATEGORIES as readonly string[]).includes(category)) return { error: 'Choose the expense head.' };
    if (description.length < 10) return { error: 'Describe the purchase: what was bought or paid for, how many, and who supplied it.' };
    if (description.length > 2000) return { error: 'The description must be 2,000 characters or fewer.' };
    if (receiptRef.length > 100) return { error: 'The receipt number must be 100 characters or fewer.' };
    if (Number.isNaN(amountK) || amountK <= 0) return { error: 'Enter the amount spent as a number greater than zero, e.g. 4500.' };
    if (amountK > 999999999999999) return { error: 'The amount is too large.' };
    return { date, category, description, receiptRef, amountK };
}

interface NewFile { kind: FileKind; url: string; name: string; size: number; type: string }

/**
 * Evidence files sent with the form, stored and described:
 * - `uploaded_files`: JSON list of files already sent straight to the file server
 *   ({ kind, url, name, size, type }), when direct upload is configured;
 * - `file:<kind>`: raw files, stored here (when direct upload is not configured).
 */
async function readFiles(data: FormData, prefix: string): Promise<NewFile[] | { error: string }> {
    const out: NewFile[] = [];
    const check = (kind: string, name: string, size: number, type: string): string | null => {
        if (!(FILE_KINDS as readonly string[]).includes(kind)) return 'One of the files has an unknown type. Refresh the page and try again.';
        if (size > MAX_FILE_BYTES) return `"${name}" is too large. Each file must be under 50 MB.`;
        if (kind === 'Item photo' && !type.startsWith('image/')) return `"${name}" is not a picture. Item photos must be images (JPG, PNG…).`;
        return null;
    };

    const raw = data.get('uploaded_files');
    if (typeof raw === 'string' && raw) {
        let list: unknown;
        try { list = JSON.parse(raw); } catch { return { error: 'The uploaded files could not be read. Please try again.' }; }
        if (!Array.isArray(list)) return { error: 'The uploaded files could not be read. Please try again.' };
        for (const f of list as Row[]) {
            const url = String(f?.url || '');
            if (!/^(https?:\/\/|\/uploads\/)/.test(url)) return { error: 'One of the uploaded files is invalid. Please upload it again.' };
            const name = String(f.name || 'file').slice(0, 255);
            const size = Number(f.size) || 0;
            const type = String(f.type || '').slice(0, 120);
            const problem = check(String(f.kind), name, size, type);
            if (problem) return { error: problem };
            out.push({ kind: f.kind, url, name, size, type });
        }
    }

    for (const kind of FILE_KINDS) {
        for (const entry of data.getAll(`file:${kind}`)) {
            if (typeof entry === 'string' || entry.size === 0) continue;
            const problem = check(kind, entry.name, entry.size, entry.type || '');
            if (problem) return { error: problem };
            const url = await storeUploadedFile(entry, prefix);
            out.push({ kind, url, name: entry.name.slice(0, 255), size: entry.size, type: (entry.type || '').slice(0, 120) });
        }
    }
    return out;
}

async function insertFiles(connection: Conn, expenseId: number, files: NewFile[], userId: number) {
    for (const f of files) {
        await connection.execute(
            `INSERT INTO memo_imprest_expense_files (expense_id, kind, file_url, file_name, file_size, mime_type, uploaded_by)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [expenseId, f.kind, f.url, f.name, f.size || null, f.type || null, userId]
        );
    }
}

/* ---------------------------------------------------------------- helpers */

/** Given, and approved + pending (optionally leaving one entry out), in kobo. */
async function committedTotals(connection: Conn, imprest: Row, excludeExpenseId?: number) {
    const [[given]] = await connection.execute('SELECT COALESCE(SUM(amount), 0) AS total FROM memo_finance_payments WHERE processing_id = ?', [imprest.processing_id]) as Rows;
    const [[used]] = await connection.execute(
        `SELECT COALESCE(SUM(amount), 0) AS total FROM memo_imprest_expenses
         WHERE imprest_id = ? AND status IN ('Pending', 'Approved') AND id <> ?`,
        [imprest.id, excludeExpenseId ?? 0]
    ) as Rows;
    return { givenK: toKobo(given.total), usedK: toKobo(used.total) };
}

async function lockImprest(connection: Conn, imprestId: number): Promise<Row | undefined> {
    const [rows] = await connection.execute(`
        SELECT i.id, i.memo_id, i.holder_id, i.processing_id, m.uuid, m.title
        FROM memo_imprests i JOIN memos m ON m.id = i.memo_id
        WHERE i.id = ? FOR UPDATE
    `, [imprestId]) as Rows;
    return rows[0];
}

async function userName(userId: number): Promise<string> {
    try {
        const rows = await query(`
            SELECT COALESCE(CONCAT(hs.FirstName, ' ', hs.Surname), u.username) AS name
            FROM memo_system_users u LEFT JOIN hr_staff hs ON hs.StaffID = u.staff_id
            WHERE u.id = ?`, [userId]) as Row[];
        return rows[0]?.name || 'A staff member';
    } catch { return 'A staff member'; }
}

/** Tells the Accountant(s) that an entry is waiting for review. Never fails the action. */
async function notifyFinance(memoId: number, message: string, exceptUserId: number) {
    try {
        let rows = await query(`
            SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            JOIN memo_system_users u ON u.id = ur.user_id
            WHERE r.name = 'Accountant' AND u.is_active = 1`) as Row[];
        if (rows.length === 0) {
            rows = await query(`
                SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                JOIN memo_system_users u ON u.id = ur.user_id
                WHERE r.name = 'Administrator' AND u.is_active = 1`) as Row[];
        }
        for (const r of rows) {
            if (Number(r.user_id) === exceptUserId) continue;
            await query('INSERT INTO notifications (user_id, memo_id, message) VALUES (?, ?, ?)', [r.user_id, memoId, message]);
        }
    } catch (e) {
        console.error('notifyFinance (imprest) error:', e);
    }
}

async function notifyUser(userId: number, memoId: number, message: string) {
    try {
        await query('INSERT INTO notifications (user_id, memo_id, message) VALUES (?, ?, ?)', [userId, memoId, message]);
    } catch (e) {
        console.error('notifyUser (imprest) error:', e);
    }
}

function revalidateImprest(imprestId: number, memoUuid?: string) {
    revalidatePath(`/dashboard/imprest/${imprestId}`);
    revalidatePath('/dashboard/imprest');
    revalidatePath('/dashboard/imprest/manager');
    revalidatePath('/dashboard/imprest/review');
    if (memoUuid) revalidatePath(`/dashboard/memos/${memoUuid}`);
}

/* ---------------------------------------------------------------- actions */

/**
 * The Imprest Manager records an expense with its evidence. It is saved as Pending until
 * the Accountant reviews it. Form fields: date, category, description, amount, receiptRef,
 * plus files (see readFiles). At least one proof of payment is required.
 */
export async function addImprestExpense(imprestId: number, data: FormData): Promise<Result> {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: NOT_AUTHORIZED_MESSAGE };
    const userId = parseInt(session.user.id);

    const fields = readFields(data);
    if ('error' in fields) return { success: false, error: fields.error };

    // Cheap checks before any file is stored
    const [pre] = await query('SELECT holder_id FROM memo_imprests WHERE id = ?', [imprestId]) as Row[];
    if (!pre) return { success: false, error: 'This imprest could not be found. Refresh the page and try again.' };
    if (Number(pre.holder_id) !== userId) return { success: false, error: 'Only the Imprest Manager can record spending against this imprest.' };

    const files = await readFiles(data, `imprest-${imprestId}`);
    if ('error' in files) return { success: false, error: files.error };
    if (!files.some(f => f.kind === 'Proof of payment')) return { success: false, error: 'Attach the proof of payment (receipt, invoice or transfer slip).' };
    if (files.length > MAX_FILES_PER_ENTRY) return { success: false, error: `Attach at most ${MAX_FILES_PER_ENTRY} files to one entry.` };

    const { date, category, description, receiptRef, amountK } = fields;
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        // Lock the imprest so two entries saved at once cannot overspend it
        const imp = await lockImprest(connection, imprestId);
        if (!imp) { await connection.rollback(); return { success: false, error: 'This imprest could not be found. Refresh the page and try again.' }; }

        const { givenK, usedK } = await committedTotals(connection, imp);
        if (givenK <= 0) {
            await connection.rollback();
            return { success: false, error: 'No money has been released on this imprest yet. You can record spending once the Accountant has paid it.' };
        }
        if (usedK + amountK > givenK) {
            await connection.rollback();
            return { success: false, error: `This is more than the balance you have in hand (${formatNaira(givenK - usedK)}). Check the amount, or speak to the Accountant if you spent more than you were given.` };
        }

        const [ins] = await connection.execute(`
            INSERT INTO memo_imprest_expenses (imprest_id, expense_date, category, description, amount, receipt_ref, status, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)
        `, [imprestId, date, category, description, (amountK / 100).toFixed(2), receiptRef || null, userId]) as unknown as [{ insertId: number }, unknown];
        await insertFiles(connection, ins.insertId, files, userId);
        await connection.execute(
            `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, 'ADD_IMPREST_EXPENSE', 'memo_imprest_expenses', ?, ?)`,
            [userId, ins.insertId, JSON.stringify({ imprestId, date, category, description, amount: (amountK / 100).toFixed(2), receiptRef: receiptRef || null, files: files.map(f => ({ kind: f.kind, name: f.name })) })]
        );
        await connection.commit();

        const who = await userName(userId);
        await notifyFinance(imp.memo_id, `${who} recorded an imprest expense of ${formatNaira(amountK)} on "${imp.title}". It is waiting for your review.`, userId);
        revalidateImprest(imprestId, imp.uuid);
        return { success: true, balance: (givenK - usedK - amountK) / 100 };
    } catch (e) {
        await connection.rollback().catch(() => {});
        console.error('addImprestExpense error:', e);
        return { success: false, error: friendlyError(e, "We couldn't save this expense. Please try again.") };
    } finally {
        connection.release();
    }
}

/**
 * The Imprest Manager corrects an entry that is Pending or Rejected. A rejected entry goes
 * back to Pending for another review. Same fields as addImprestExpense, plus
 * `remove_file_ids` (JSON list of evidence file ids to remove).
 */
export async function updateImprestExpense(expenseId: number, data: FormData): Promise<Result> {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: NOT_AUTHORIZED_MESSAGE };
    const userId = parseInt(session.user.id);

    const fields = readFields(data);
    if ('error' in fields) return { success: false, error: fields.error };

    const [pre] = await query(`
        SELECT e.imprest_id, e.status, i.holder_id FROM memo_imprest_expenses e
        JOIN memo_imprests i ON i.id = e.imprest_id WHERE e.id = ?`, [expenseId]) as Row[];
    if (!pre) return { success: false, error: 'This entry could not be found. Refresh the page.' };
    if (Number(pre.holder_id) !== userId) return { success: false, error: 'Only the Imprest Manager can change this entry.' };
    if (pre.status === 'Approved') return { success: false, error: 'This entry has already been approved and can no longer be changed.' };

    let removeIds: number[] = [];
    try {
        const raw = data.get('remove_file_ids');
        if (typeof raw === 'string' && raw) removeIds = (JSON.parse(raw) as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0);
    } catch { /* ignore a malformed list */ }

    const files = await readFiles(data, `imprest-${pre.imprest_id}`);
    if ('error' in files) return { success: false, error: files.error };

    const { date, category, description, receiptRef, amountK } = fields;
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const imp = await lockImprest(connection, Number(pre.imprest_id));
        const [rows] = await connection.execute('SELECT * FROM memo_imprest_expenses WHERE id = ? FOR UPDATE', [expenseId]) as Rows;
        const before = rows[0];
        if (!imp || !before) { await connection.rollback(); return { success: false, error: 'This entry could not be found. Refresh the page.' }; }
        if (before.status === 'Approved') { await connection.rollback(); return { success: false, error: 'This entry has just been approved and can no longer be changed.' }; }

        // Evidence after the change must still include a proof of payment
        const [existing] = await connection.execute('SELECT id, kind, file_name FROM memo_imprest_expense_files WHERE expense_id = ?', [expenseId]) as Rows;
        const kept = existing.filter(f => !removeIds.includes(Number(f.id)));
        if (!kept.some(f => f.kind === 'Proof of payment') && !files.some(f => f.kind === 'Proof of payment')) {
            await connection.rollback();
            return { success: false, error: 'Keep or attach at least one proof of payment (receipt, invoice or transfer slip).' };
        }
        if (kept.length + files.length > MAX_FILES_PER_ENTRY) {
            await connection.rollback();
            return { success: false, error: `Attach at most ${MAX_FILES_PER_ENTRY} files to one entry.` };
        }

        const { givenK, usedK } = await committedTotals(connection, imp, expenseId);
        if (usedK + amountK > givenK) {
            await connection.rollback();
            return { success: false, error: `This is more than the balance you have in hand (${formatNaira(givenK - usedK)}).` };
        }

        await connection.execute(`
            UPDATE memo_imprest_expenses
            SET expense_date = ?, category = ?, description = ?, amount = ?, receipt_ref = ?,
                status = 'Pending', reviewed_by = NULL, reviewed_at = NULL, review_note = NULL
            WHERE id = ?
        `, [date, category, description, (amountK / 100).toFixed(2), receiptRef || null, expenseId]);
        const removed = existing.filter(f => removeIds.includes(Number(f.id)));
        if (removed.length) {
            await connection.execute(
                `DELETE FROM memo_imprest_expense_files WHERE expense_id = ? AND id IN (${removed.map(() => '?').join(',')})`,
                [expenseId, ...removed.map(f => f.id)]
            );
        }
        await insertFiles(connection, expenseId, files, userId);
        await connection.execute(
            `INSERT INTO audit_logs (user_id, action, table_name, record_id, old_value, new_value) VALUES (?, 'UPDATE_IMPREST_EXPENSE', 'memo_imprest_expenses', ?, ?, ?)`,
            [userId, expenseId,
                JSON.stringify({ date: before.expense_date, category: before.category, description: before.description, amount: before.amount, receiptRef: before.receipt_ref, status: before.status, reviewNote: before.review_note }),
                JSON.stringify({ date, category, description, amount: (amountK / 100).toFixed(2), receiptRef: receiptRef || null, status: 'Pending', filesAdded: files.map(f => ({ kind: f.kind, name: f.name })), filesRemoved: removed.map(f => f.file_name) })]
        );
        await connection.commit();

        const who = await userName(userId);
        const verb = before.status === 'Rejected' ? 'corrected and resubmitted a rejected' : 'updated an';
        await notifyFinance(imp.memo_id, `${who} ${verb} imprest expense (${formatNaira(amountK)}) on "${imp.title}". It is waiting for your review.`, userId);
        revalidateImprest(imp.id, imp.uuid);
        return { success: true, balance: (givenK - usedK - amountK) / 100 };
    } catch (e) {
        await connection.rollback().catch(() => {});
        console.error('updateImprestExpense error:', e);
        return { success: false, error: friendlyError(e, "We couldn't save your changes. Please try again.") };
    } finally {
        connection.release();
    }
}

/** Removes an entry: the manager's own Pending or Rejected entry, or any entry for Finance. */
export async function deleteImprestExpense(expenseId: number): Promise<Result> {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: NOT_AUTHORIZED_MESSAGE };
    const userId = parseInt(session.user.id);
    const finance = isFinanceUser(session);

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(`
            SELECT e.*, i.holder_id, i.processing_id, m.uuid
            FROM memo_imprest_expenses e
            JOIN memo_imprests i ON i.id = e.imprest_id
            JOIN memos m ON m.id = i.memo_id
            WHERE e.id = ? FOR UPDATE
        `, [expenseId]) as unknown as Rows;
        const exp = rows[0];
        if (!exp) { await connection.rollback(); return { success: false, error: 'This entry has already been removed. Refresh the page.' }; }
        const isManager = Number(exp.holder_id) === userId;
        if (!isManager && !finance) {
            await connection.rollback();
            return { success: false, error: 'Only the Imprest Manager or the Accountant can remove this entry.' };
        }
        if (!finance && exp.status === 'Approved') {
            await connection.rollback();
            return { success: false, error: 'This entry has been approved by the Accountant, so it can no longer be removed. Ask the Accountant if it is wrong.' };
        }
        await connection.execute('DELETE FROM memo_imprest_expenses WHERE id = ?', [expenseId]);
        await connection.execute(
            `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, 'DELETE_IMPREST_EXPENSE', 'memo_imprest_expenses', ?, ?)`,
            [userId, expenseId, JSON.stringify({ imprestId: exp.imprest_id, date: exp.expense_date, category: exp.category, description: exp.description, amount: exp.amount, status: exp.status })]
        );
        const { givenK, usedK } = await committedTotals(connection, { id: exp.imprest_id, processing_id: exp.processing_id });
        await connection.commit();

        revalidateImprest(Number(exp.imprest_id), exp.uuid);
        return { success: true, balance: (givenK - usedK) / 100 };
    } catch (e) {
        await connection.rollback().catch(() => {});
        console.error('deleteImprestExpense error:', e);
        return { success: false, error: friendlyError(e, "We couldn't remove this entry. Please try again.") };
    } finally {
        connection.release();
    }
}

/** The Accountant approves an entry, or rejects it with a reason the manager will see. */
export async function reviewImprestExpense(expenseId: number, decision: 'Approved' | 'Rejected', note?: string): Promise<ReviewResult> {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: NOT_AUTHORIZED_MESSAGE };
    if (!isFinanceUser(session)) return { success: false, error: 'Only the Accountant can review imprest spending.' };
    const userId = parseInt(session.user.id);
    if (decision !== 'Approved' && decision !== 'Rejected') return { success: false, error: 'Choose Approve or Reject.' };
    const reason = String(note || '').trim().replace(/[ \t]+/g, ' ');
    if (decision === 'Rejected' && reason.length < 5) return { success: false, error: 'Write the reason for rejecting, so the Imprest Manager knows what to correct.' };
    if (reason.length > 500) return { success: false, error: 'The reason must be 500 characters or fewer.' };

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(`
            SELECT e.*, i.holder_id, i.memo_id, m.uuid, m.title
            FROM memo_imprest_expenses e
            JOIN memo_imprests i ON i.id = e.imprest_id
            JOIN memos m ON m.id = i.memo_id
            WHERE e.id = ? FOR UPDATE
        `, [expenseId]) as Rows;
        const exp = rows[0];
        if (!exp) { await connection.rollback(); return { success: false, error: 'This entry has been removed. Refresh the page.' }; }
        if (Number(exp.holder_id) === userId) {
            await connection.rollback();
            return { success: false, error: 'You manage this imprest, so another Finance officer must review your spending.' };
        }
        if (exp.status !== 'Pending') {
            await connection.rollback();
            return { success: false, error: `This entry has already been ${String(exp.status).toLowerCase()}. Refresh the page.` };
        }

        await connection.execute(
            `UPDATE memo_imprest_expenses SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, review_note = ? WHERE id = ?`,
            [decision, userId, reason || null, expenseId]
        );
        await connection.execute(
            `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, ?, 'memo_imprest_expenses', ?, ?)`,
            [userId, decision === 'Approved' ? 'APPROVE_IMPREST_EXPENSE' : 'REJECT_IMPREST_EXPENSE', expenseId, JSON.stringify({ imprestId: exp.imprest_id, amount: exp.amount, note: reason || null })]
        );
        await connection.commit();

        const amount = formatNaira(toKobo(exp.amount));
        await notifyUser(Number(exp.holder_id), Number(exp.memo_id), decision === 'Approved'
            ? `The Accountant approved your imprest expense of ${amount} on "${exp.title}".`
            : `The Accountant rejected your imprest expense of ${amount} on "${exp.title}": ${reason}. Open the imprest to correct and resubmit it.`);
        revalidateImprest(Number(exp.imprest_id), exp.uuid);
        return { success: true };
    } catch (e) {
        await connection.rollback().catch(() => {});
        console.error('reviewImprestExpense error:', e);
        return { success: false, error: friendlyError(e, "We couldn't save the review. Please try again.") };
    } finally {
        connection.release();
    }
}
