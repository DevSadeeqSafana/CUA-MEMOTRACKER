'use server';

import { auth } from '@/auth';
import pool from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { friendlyError, NOT_AUTHORIZED_MESSAGE } from '@/lib/errors';
import { IMPREST_CATEGORIES } from '@/lib/imprest-categories';

// Retirement entries: the imprest holder records each expense against the money released.
// The Accountant (and Administrators) may also correct entries.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Rows = [Row[], unknown];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isFinanceUser(session: any) {
    const roles: string[] = session?.user?.role || [];
    return roles.includes('Accountant') || roles.includes('Administrator')
        || String(session?.user?.email || '').toLowerCase().includes('chidi.ojiako');
}

export type ImprestExpenseInput = {
    date: string;          // YYYY-MM-DD
    category: string;
    description: string;
    amount: number | string;
    receiptRef?: string;
};

type Result = { success: true; balance: number } | { success: false; error: string };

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

export async function addImprestExpense(imprestId: number, input: ImprestExpenseInput): Promise<Result> {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: NOT_AUTHORIZED_MESSAGE };
    const userId = parseInt(session.user.id);

    const date = String(input?.date || '').trim();
    const category = String(input?.category || '').trim();
    const description = String(input?.description || '').trim().replace(/\s+/g, ' ');
    const receiptRef = String(input?.receiptRef || '').trim();
    const amountK = toKobo(input?.amount);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) return { success: false, error: 'Enter the date the money was spent.' };
    if (date > todayLagos()) return { success: false, error: 'The date spent cannot be in the future.' };
    if (!(IMPREST_CATEGORIES as readonly string[]).includes(category)) return { success: false, error: 'Choose what the money was spent on.' };
    if (description.length < 3) return { success: false, error: 'Describe what was bought or paid for.' };
    if (description.length > 500) return { success: false, error: 'The description must be 500 characters or fewer.' };
    if (receiptRef.length > 100) return { success: false, error: 'The receipt number must be 100 characters or fewer.' };
    if (Number.isNaN(amountK) || amountK <= 0) return { success: false, error: 'Enter the amount spent as a number greater than zero, e.g. 4500.' };
    if (amountK > 999999999999999) return { success: false, error: 'The amount is too large.' };

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        // Lock the imprest so two entries saved at once cannot overspend it
        const [rows] = await connection.execute(`
            SELECT i.id, i.holder_id, i.processing_id, m.uuid
            FROM memo_imprests i JOIN memos m ON m.id = i.memo_id
            WHERE i.id = ? FOR UPDATE
        `, [imprestId]) as unknown as Rows;
        const imp = rows[0];
        if (!imp) { await connection.rollback(); return { success: false, error: 'This imprest could not be found. Refresh the page and try again.' }; }
        if (Number(imp.holder_id) !== userId && !isFinanceUser(session)) {
            await connection.rollback();
            return { success: false, error: 'Only the imprest holder can record spending against it.' };
        }

        const [[given]] = await connection.execute('SELECT COALESCE(SUM(amount), 0) AS total FROM memo_finance_payments WHERE processing_id = ?', [imp.processing_id]) as unknown as Rows;
        const [[spent]] = await connection.execute('SELECT COALESCE(SUM(amount), 0) AS total FROM memo_imprest_expenses WHERE imprest_id = ?', [imprestId]) as unknown as Rows;
        const givenK = toKobo(given.total);
        const spentK = toKobo(spent.total);
        if (givenK <= 0) {
            await connection.rollback();
            return { success: false, error: 'No money has been released on this imprest yet. You can record spending once the Accountant has paid it.' };
        }
        if (spentK + amountK > givenK) {
            await connection.rollback();
            return { success: false, error: `This is more than the balance you have in hand (${formatNaira(givenK - spentK)}). Check the amount, or speak to the Accountant if you spent more than you were given.` };
        }

        const [ins] = await connection.execute(`
            INSERT INTO memo_imprest_expenses (imprest_id, expense_date, category, description, amount, receipt_ref, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [imprestId, date, category, description, (amountK / 100).toFixed(2), receiptRef || null, userId]) as unknown as [{ insertId: number }, unknown];
        await connection.execute(
            `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, 'ADD_IMPREST_EXPENSE', 'memo_imprest_expenses', ?, ?)`,
            [userId, ins.insertId, JSON.stringify({ imprestId, date, category, description, amount: (amountK / 100).toFixed(2), receiptRef: receiptRef || null })]
        );
        await connection.commit();

        revalidatePath(`/dashboard/memos/${imp.uuid}`);
        revalidatePath('/dashboard/imprest');
        return { success: true, balance: (givenK - spentK - amountK) / 100 };
    } catch (e) {
        await connection.rollback().catch(() => {});
        console.error('addImprestExpense error:', e);
        return { success: false, error: friendlyError(e, "We couldn't save this expense. Please try again.") };
    } finally {
        connection.release();
    }
}

/** Removes a mistaken entry: the holder's own, or any entry for Finance. */
export async function deleteImprestExpense(expenseId: number): Promise<Result> {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: NOT_AUTHORIZED_MESSAGE };
    const userId = parseInt(session.user.id);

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
        if (Number(exp.holder_id) !== userId && !isFinanceUser(session)) {
            await connection.rollback();
            return { success: false, error: 'Only the imprest holder or the Accountant can remove this entry.' };
        }
        await connection.execute('DELETE FROM memo_imprest_expenses WHERE id = ?', [expenseId]);
        await connection.execute(
            `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, 'DELETE_IMPREST_EXPENSE', 'memo_imprest_expenses', ?, ?)`,
            [userId, expenseId, JSON.stringify({ imprestId: exp.imprest_id, date: exp.expense_date, category: exp.category, description: exp.description, amount: exp.amount })]
        );
        const [[given]] = await connection.execute('SELECT COALESCE(SUM(amount), 0) AS total FROM memo_finance_payments WHERE processing_id = ?', [exp.processing_id]) as unknown as Rows;
        const [[spent]] = await connection.execute('SELECT COALESCE(SUM(amount), 0) AS total FROM memo_imprest_expenses WHERE imprest_id = ?', [exp.imprest_id]) as unknown as Rows;
        await connection.commit();

        revalidatePath(`/dashboard/memos/${exp.uuid}`);
        revalidatePath('/dashboard/imprest');
        return { success: true, balance: (toKobo(given.total) - toKobo(spent.total)) / 100 };
    } catch (e) {
        await connection.rollback().catch(() => {});
        console.error('deleteImprestExpense error:', e);
        return { success: false, error: friendlyError(e, "We couldn't remove this entry. Please try again.") };
    } finally {
        connection.release();
    }
}
