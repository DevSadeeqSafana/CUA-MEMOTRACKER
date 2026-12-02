import { query } from '@/lib/db';

// Imprest: money advanced to a staff member (the holder) for small expenses.
// - The Accountant marks a finance memo as imprest while processing it (memo_imprests).
// - Amount given = the payments the Accountant released on that memo (memo_finance_payments).
// - The holder records each expense against it (memo_imprest_expenses: "retirement entries").
// - Balance in hand = given - spent.
// Money is summed in kobo (integers) so totals never pick up rounding errors.
// Tables: migrations/20261202_imprest.sql

export { IMPREST_CATEGORIES } from '@/lib/imprest-categories';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export interface ImprestRelease {
    id: number;
    date: string;      // ISO
    amount: number;    // naira
    voucher: string;
}

export interface ImprestExpense {
    id: number;
    date: string;      // YYYY-MM-DD
    category: string;
    description: string;
    amount: number;
    receiptRef: string | null;
    recordedAt: string;
}

export interface ImprestRecord {
    id: number;
    memoId: number;
    memoUuid: string;
    reference: string | null;
    title: string;
    holderId: number;
    holderName: string;
    department: string | null;
    markedAt: string;
    releases: ImprestRelease[];
    expenses: ImprestExpense[];
    given: number;
    spent: number;
    balance: number;
}

export interface ImprestHolderRow {
    holderId: number;
    holderName: string;
    department: string | null;
    given: number;
    spent: number;
    balance: number;
    imprests: ImprestRecord[];
}

export interface ImprestReport {
    holders: ImprestHolderRow[];
    totals: { given: number; spent: number; balance: number; imprests: number };
}

const kobo = (v: unknown) => Math.round((Number(v) || 0) * 100);
const naira = (k: number) => k / 100;
const ymd = (v: unknown) => {
    if (!v) return '';
    if (typeof v === 'string') return v.slice(0, 10);
    const d = v as Date;
    // DATE columns come back as local-midnight Date objects
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const isMissingTable = (e: unknown) => (e as { code?: string })?.code === 'ER_NO_SUCH_TABLE';

/** Loads imprests (optionally one memo's, or one holder's) with their releases and expenses. */
async function loadImprests(filter: { memoId?: number; holderId?: number } = {}): Promise<ImprestRecord[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.memoId) { where.push('i.memo_id = ?'); params.push(filter.memoId); }
    if (filter.holderId) { where.push('i.holder_id = ?'); params.push(filter.holderId); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    // The three lists only share the filter, so fetch them at once (the database is far away)
    const [imprests, releases, expenses] = await Promise.all([
        query(`
            SELECT i.id, i.memo_id, i.holder_id, i.marked_at,
                   m.uuid, m.reference_number, m.title,
                   COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) AS holder_name,
                   COALESCE(NULLIF(m.department, ''), u.department) AS department
            FROM memo_imprests i
            JOIN memos m ON m.id = i.memo_id
            JOIN memo_system_users u ON u.id = i.holder_id
            LEFT JOIN hr_staff hs ON hs.StaffID = u.staff_id
            ${whereSql}
            ORDER BY i.marked_at ASC, i.id ASC
        `, params) as Promise<Row[]>,
        query(`
            SELECT i.id AS imprest_id, p.id, p.amount, p.paid_at, p.voucher_number
            FROM memo_imprests i
            JOIN memo_finance_payments p ON p.processing_id = i.processing_id
            ${whereSql}
            ORDER BY p.paid_at ASC, p.id ASC
        `, params) as Promise<Row[]>,
        query(`
            SELECT e.id, e.imprest_id, e.expense_date, e.category, e.description, e.amount, e.receipt_ref, e.recorded_at
            FROM memo_imprests i
            JOIN memo_imprest_expenses e ON e.imprest_id = i.id
            ${whereSql}
            ORDER BY e.expense_date ASC, e.id ASC
        `, params) as Promise<Row[]>,
    ]);

    const byId = new Map<number, ImprestRecord & { givenK: number; spentK: number }>();
    for (const r of imprests) {
        byId.set(Number(r.id), {
            id: Number(r.id),
            memoId: Number(r.memo_id),
            memoUuid: r.uuid,
            reference: r.reference_number || null,
            title: r.title,
            holderId: Number(r.holder_id),
            holderName: r.holder_name || 'Unknown staff',
            department: r.department || null,
            markedAt: new Date(r.marked_at).toISOString(),
            releases: [],
            expenses: [],
            given: 0, spent: 0, balance: 0,
            givenK: 0, spentK: 0,
        });
    }
    for (const p of releases) {
        const rec = byId.get(Number(p.imprest_id));
        if (!rec) continue;
        rec.givenK += kobo(p.amount);
        rec.releases.push({ id: Number(p.id), date: new Date(p.paid_at).toISOString(), amount: naira(kobo(p.amount)), voucher: p.voucher_number });
    }
    for (const e of expenses) {
        const rec = byId.get(Number(e.imprest_id));
        if (!rec) continue;
        rec.spentK += kobo(e.amount);
        rec.expenses.push({
            id: Number(e.id),
            date: ymd(e.expense_date),
            category: e.category,
            description: e.description,
            amount: naira(kobo(e.amount)),
            receiptRef: e.receipt_ref || null,
            recordedAt: new Date(e.recorded_at).toISOString(),
        });
    }

    return Array.from(byId.values()).map(({ givenK, spentK, ...rec }) => ({
        ...rec,
        given: naira(givenK),
        spent: naira(spentK),
        balance: naira(givenK - spentK),
    }));
}

/** The imprest on one memo, or null (also null before the imprest migration has run). */
export async function getImprestForMemo(memoId: number): Promise<ImprestRecord | null> {
    try {
        const [rec] = await loadImprests({ memoId });
        return rec ?? null;
    } catch (e) {
        if (!isMissingTable(e)) console.error('getImprestForMemo error:', e);
        return null;
    }
}

/** Imprests held by one user (their own "My imprest" list). */
export async function getImprestsForHolder(holderId: number): Promise<ImprestRecord[]> {
    try {
        return await loadImprests({ holderId });
    } catch (e) {
        if (!isMissingTable(e)) console.error('getImprestsForHolder error:', e);
        return [];
    }
}

/** Imprest report: one row per holder (given, spent, balance) with each holder's imprests behind it. */
export async function getImprestReport(): Promise<ImprestReport> {
    const records = await loadImprests();
    const map = new Map<number, ImprestHolderRow & { givenK: number; spentK: number }>();
    for (const r of records) {
        const h = map.get(r.holderId) ?? {
            holderId: r.holderId, holderName: r.holderName, department: r.department,
            given: 0, spent: 0, balance: 0, imprests: [], givenK: 0, spentK: 0,
        };
        h.givenK += kobo(r.given);
        h.spentK += kobo(r.spent);
        h.imprests.push(r);
        map.set(r.holderId, h);
    }
    let givenK = 0, spentK = 0;
    const holders = Array.from(map.values())
        .map(({ givenK: g, spentK: s, ...h }) => {
            givenK += g; spentK += s;
            return { ...h, given: naira(g), spent: naira(s), balance: naira(g - s) };
        })
        .sort((a, b) => b.balance - a.balance || a.holderName.localeCompare(b.holderName));
    return {
        holders,
        totals: { given: naira(givenK), spent: naira(spentK), balance: naira(givenK - spentK), imprests: records.length },
    };
}
