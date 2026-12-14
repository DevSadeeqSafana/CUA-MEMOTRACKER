import { query } from '@/lib/db';

// Imprest: money advanced to a staff member (the holder) for small expenses.
// - The Accountant marks a finance memo as imprest while processing it (memo_imprests).
// - Amount given = the payments the Accountant released on that memo (memo_finance_payments).
// - The holder (the "Imprest Manager") records each expense against it, with evidence files
//   (memo_imprest_expenses + memo_imprest_expense_files: "retirement entries").
// - The Accountant reviews each entry: Pending -> Approved, or Rejected with a reason
//   (the manager can then correct it, which sends it back to Pending).
// - Spent = Approved entries; Pending = entries awaiting review; Rejected entries count nowhere.
// - Balance in hand = given - approved - pending: the cash the manager should still hold.
// Money is summed in kobo (integers) so totals never pick up rounding errors.
// Tables: migrations/20261202_imprest.sql, migrations/20261214_imprest_review.sql

export { IMPREST_CATEGORIES } from '@/lib/imprest-categories';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export interface ImprestRelease {
    id: number;
    date: string;      // ISO
    amount: number;    // naira
    voucher: string;
}

export type ImprestExpenseStatus = 'Pending' | 'Approved' | 'Rejected';
export type ImprestFileKind = 'Proof of payment' | 'Item photo' | 'Other evidence';

export interface ImprestExpenseFile {
    id: number;
    kind: ImprestFileKind;
    url: string;
    name: string;
    size: number;
    type: string;
    uploadedAt: string;
}

export interface ImprestExpense {
    id: number;
    date: string;      // YYYY-MM-DD
    category: string;
    description: string;
    amount: number;
    receiptRef: string | null;
    recordedAt: string;
    updatedAt: string | null;
    status: ImprestExpenseStatus;
    reviewNote: string | null;
    reviewedAt: string | null;
    reviewerName: string | null;
    files: ImprestExpenseFile[];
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
    spent: number;      // approved entries
    pending: number;    // entries awaiting the Accountant's review
    balance: number;    // given - spent - pending
    pendingCount: number;
    rejectedCount: number;
}

export interface ImprestHolderRow {
    holderId: number;
    holderName: string;
    department: string | null;
    given: number;
    spent: number;
    pending: number;
    balance: number;
    imprests: ImprestRecord[];
}

export interface ImprestReport {
    holders: ImprestHolderRow[];
    totals: { given: number; spent: number; pending: number; balance: number; imprests: number };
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
async function loadImprests(filter: { id?: number; memoId?: number; holderId?: number } = {}): Promise<ImprestRecord[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.id) { where.push('i.id = ?'); params.push(filter.id); }
    if (filter.memoId) { where.push('i.memo_id = ?'); params.push(filter.memoId); }
    if (filter.holderId) { where.push('i.holder_id = ?'); params.push(filter.holderId); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    // The three lists only share the filter, so fetch them at once (the database is far away)
    const [imprests, releases, expenses, files] = await Promise.all([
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
            SELECT e.id, e.imprest_id, e.expense_date, e.category, e.description, e.amount, e.receipt_ref, e.recorded_at,
                   e.updated_at, e.status, e.review_note, e.reviewed_at,
                   COALESCE(CONCAT(rs.FirstName, ' ', rs.Surname), ru.username) AS reviewer_name
            FROM memo_imprests i
            JOIN memo_imprest_expenses e ON e.imprest_id = i.id
            LEFT JOIN memo_system_users ru ON ru.id = e.reviewed_by
            LEFT JOIN hr_staff rs ON rs.StaffID = ru.staff_id
            ${whereSql}
            ORDER BY e.expense_date ASC, e.id ASC
        `, params) as Promise<Row[]>,
        query(`
            SELECT f.id, f.expense_id, f.kind, f.file_url, f.file_name, f.file_size, f.mime_type, f.uploaded_at
            FROM memo_imprests i
            JOIN memo_imprest_expenses e ON e.imprest_id = i.id
            JOIN memo_imprest_expense_files f ON f.expense_id = e.id
            ${whereSql}
            ORDER BY f.id ASC
        `, params) as Promise<Row[]>,
    ]);

    const filesByExpense = new Map<number, ImprestExpenseFile[]>();
    for (const f of files) {
        const list = filesByExpense.get(Number(f.expense_id)) ?? [];
        list.push({
            id: Number(f.id),
            kind: f.kind,
            url: f.file_url,
            name: f.file_name,
            size: Number(f.file_size) || 0,
            type: f.mime_type || '',
            uploadedAt: new Date(f.uploaded_at).toISOString(),
        });
        filesByExpense.set(Number(f.expense_id), list);
    }

    const byId = new Map<number, ImprestRecord & { givenK: number; spentK: number; pendingK: number }>();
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
            given: 0, spent: 0, pending: 0, balance: 0,
            pendingCount: 0, rejectedCount: 0,
            givenK: 0, spentK: 0, pendingK: 0,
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
        const status = (e.status || 'Approved') as ImprestExpenseStatus;
        if (status === 'Approved') rec.spentK += kobo(e.amount);
        else if (status === 'Pending') { rec.pendingK += kobo(e.amount); rec.pendingCount += 1; }
        else rec.rejectedCount += 1;
        rec.expenses.push({
            id: Number(e.id),
            date: ymd(e.expense_date),
            category: e.category,
            description: e.description,
            amount: naira(kobo(e.amount)),
            receiptRef: e.receipt_ref || null,
            recordedAt: new Date(e.recorded_at).toISOString(),
            updatedAt: e.updated_at ? new Date(e.updated_at).toISOString() : null,
            status,
            reviewNote: e.review_note || null,
            reviewedAt: e.reviewed_at ? new Date(e.reviewed_at).toISOString() : null,
            reviewerName: e.reviewer_name || null,
            files: filesByExpense.get(Number(e.id)) ?? [],
        });
    }

    return Array.from(byId.values()).map(({ givenK, spentK, pendingK, ...rec }) => ({
        ...rec,
        given: naira(givenK),
        spent: naira(spentK),
        pending: naira(pendingK),
        balance: naira(givenK - spentK - pendingK),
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

/** One imprest by its id, or null. */
export async function getImprest(id: number): Promise<ImprestRecord | null> {
    if (!Number.isInteger(id) || id <= 0) return null;
    try {
        const [rec] = await loadImprests({ id });
        return rec ?? null;
    } catch (e) {
        if (!isMissingTable(e)) console.error('getImprest error:', e);
        return null;
    }
}

/** Imprests managed (held) by one user: their "Imprest Manager" list. */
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
    const map = new Map<number, ImprestHolderRow & { givenK: number; spentK: number; pendingK: number }>();
    for (const r of records) {
        const h = map.get(r.holderId) ?? {
            holderId: r.holderId, holderName: r.holderName, department: r.department,
            given: 0, spent: 0, pending: 0, balance: 0, imprests: [], givenK: 0, spentK: 0, pendingK: 0,
        };
        h.givenK += kobo(r.given);
        h.spentK += kobo(r.spent);
        h.pendingK += kobo(r.pending);
        h.imprests.push(r);
        map.set(r.holderId, h);
    }
    let givenK = 0, spentK = 0, pendingK = 0;
    const holders = Array.from(map.values())
        .map(({ givenK: g, spentK: s, pendingK: p, ...h }) => {
            givenK += g; spentK += s; pendingK += p;
            return { ...h, given: naira(g), spent: naira(s), pending: naira(p), balance: naira(g - s - p) };
        })
        .sort((a, b) => b.balance - a.balance || a.holderName.localeCompare(b.holderName));
    return {
        holders,
        totals: { given: naira(givenK), spent: naira(spentK), pending: naira(pendingK), balance: naira(givenK - spentK - pendingK), imprests: records.length },
    };
}

/** Imprests with entries waiting for the Accountant's review (the review queue), oldest first. */
export async function getImprestsAwaitingReview(): Promise<ImprestRecord[]> {
    try {
        const records = await loadImprests();
        return records
            .filter(r => r.pendingCount > 0)
            .map(r => ({ ...r, expenses: r.expenses.filter(e => e.status === 'Pending') }))
            .sort((a, b) => (a.expenses[0]?.recordedAt ?? '').localeCompare(b.expenses[0]?.recordedAt ?? ''));
    } catch (e) {
        if (!isMissingTable(e)) console.error('getImprestsAwaitingReview error:', e);
        return [];
    }
}
