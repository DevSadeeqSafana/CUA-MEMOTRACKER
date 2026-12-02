import { query } from '@/lib/db';
import { getFinanceReport, FINANCE_STATUSES, type FinanceReport, type FinanceReportFilters } from '@/lib/finance-report';

// Expense report by category: every finance memo in the period, grouped by expense type
// (budget category), with who requested it, their department, the amount and what has been paid.
// Built on getFinanceReport, so its figures always match the Finance Reports page.
// - Period: memos sent to the Accountant from / to (the same filter as the rest of the page)
// - Rejected memos are left out unless the Rejected status is chosen
// Shared by the Finance Reports page and its PDF / Excel / CSV exports.

export interface ExpenseReportFilters {
    from?: string;
    to?: string;
    category?: string;
    department?: string;
    staff?: string | number;
    status?: string;
}

export interface ExpenseLine {
    processingId: number;
    uuid: string;
    reference: string | null;
    title: string;
    date: string; // ISO, sent to the Accountant
    initiatedBy: string;
    department: string;
    payee: string | null;
    status: string;
    amount: number;
    paid: number;
    balance: number;
    paymentCount: number;
    daysInQueue: number;
}

export interface ExpenseCategoryGroup {
    category: string;
    lines: ExpenseLine[];
    amount: number;
    paid: number;
    balance: number;
}

export interface ExpenseReport {
    finance: FinanceReport;
    groups: ExpenseCategoryGroup[];
    totals: { count: number; amount: number; paid: number; balance: number };
    period: { from: string; to: string; label: string; isAllDates: boolean };
    semester: string;
    /** filters as printed on the report: label + value, in a fixed order */
    applied: { label: string; value: string }[];
    options: { categories: string[]; departments: string[]; staff: { id: number; name: string }[] };
    excludesRejected: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const kobo = (v: number) => Math.round(v * 100);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 2026-11-01 -> 1 November 2026 (calendar dates, no time zone shift) */
export function longDay(ymd: string) {
    const [y, m, d] = ymd.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Today in Nigeria, YYYY-MM-DD */
export function todayLagos() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
}

/** Day the memo was sent to Finance, as a Nigerian calendar date (YYYY-MM-DD) */
export function lagosDay(iso: string) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(iso));
}

type OptionRow = { kind: string; value: string; id: number | null };

async function loadOptions() {
    const rows = await query(`
        SELECT 'department' AS kind, COALESCE(NULLIF(m.department, ''), 'Unspecified') AS value, NULL AS id
          FROM memo_finance_processing fp JOIN memos m ON m.id = fp.memo_id
         GROUP BY value
        UNION ALL
        SELECT 'staff', COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username), u.id
          FROM memo_finance_processing fp
          JOIN memos m ON m.id = fp.memo_id
          JOIN memo_system_users u ON u.id = m.created_by
          LEFT JOIN hr_staff hs ON hs.StaffID = u.staff_id
         GROUP BY u.id, hs.FirstName, hs.MiddleName, hs.Surname, u.username
    `) as OptionRow[];
    const byName = (a: string, b: string) => a.localeCompare(b);
    return {
        departments: rows.filter(r => r.kind === 'department').map(r => r.value).sort(byName),
        staff: rows.filter(r => r.kind === 'staff').map(r => ({ id: Number(r.id), name: r.value || `User #${r.id}` }))
            .sort((a, b) => byName(a.name, b.name)),
    };
}

/** Semesters (timetable_semester) that overlap the period, e.g. "Trimester 3 2026 (26C)". */
async function semestersFor(from: string, to: string): Promise<string> {
    try {
        const rows = await query(`
            SELECT SemesterCode, COALESCE(NULLIF(Description, ''), SemesterName, SemesterCode) AS label
            FROM timetable_semester
            WHERE StartDate <= ? AND EndDate >= ?
            ORDER BY StartDate ASC
        `, [to, from]) as { SemesterCode: string; label: string }[];
        if (rows.length === 0) return 'Outside the academic calendar';
        if (rows.length > 3) return `${rows[0].label} to ${rows[rows.length - 1].label}`;
        return rows.map(r => `${r.label} (${r.SemesterCode})`).join(', ');
    } catch (e) {
        console.error('semestersFor error:', e);
        return '—';
    }
}

export async function getExpenseReport(input: ExpenseReportFilters = {}): Promise<ExpenseReport> {
    const staffId = Number(input.staff);
    const filters: FinanceReportFilters = {
        from: input.from && DATE_RE.test(input.from) ? input.from : '',
        to: input.to && DATE_RE.test(input.to) ? input.to : '',
        category: input.category || '',
        department: input.department || '',
        status: input.status || '',
        createdBy: Number.isInteger(staffId) && staffId > 0 ? staffId : undefined,
    };
    if (filters.from && filters.to && filters.from > filters.to) [filters.from, filters.to] = [filters.to, filters.from];

    const [finance, options] = await Promise.all([getFinanceReport(filters), loadOptions()]);
    const f = finance.filters;

    // Group by expense type; Rejected memos only when asked for
    const excludesRejected = f.status !== 'Rejected';
    const map = new Map<string, ExpenseCategoryGroup & { a: number; p: number; b: number }>();
    for (const o of finance.obligations) {
        if (excludesRejected && o.status === 'Rejected') continue;
        const g = map.get(o.category) ?? { category: o.category, lines: [], amount: 0, paid: 0, balance: 0, a: 0, p: 0, b: 0 };
        g.lines.push({
            processingId: o.processingId, uuid: o.uuid, reference: o.reference, title: o.title, date: o.routedAt,
            initiatedBy: o.initiatedBy, department: o.department || 'Unspecified', payee: o.payee, status: o.status,
            amount: o.expected, paid: o.paid, balance: o.balance,
            paymentCount: o.paymentCount, daysInQueue: o.daysSinceRouted,
        });
        g.a += kobo(o.expected); g.p += kobo(o.paid); g.b += kobo(o.balance);
        map.set(o.category, g);
    }
    let a = 0, p = 0, b = 0, count = 0;
    const groups = Array.from(map.values())
        .map(({ a: ga, p: gp, b: gb, ...g }) => {
            a += ga; p += gp; b += gb; count += g.lines.length;
            g.lines.sort((x, y) => x.date.localeCompare(y.date));
            return { ...g, amount: ga / 100, paid: gp / 100, balance: gb / 100 };
        })
        // Largest spend first; Uncategorised last
        .sort((x, y) => (x.category === 'Uncategorised' ? 1 : 0) - (y.category === 'Uncategorised' ? 1 : 0) || y.amount - x.amount);

    // Reporting period: the dates chosen, else from the first memo to today
    const today = todayLagos();
    const firstDay = finance.obligations.length
        ? finance.obligations.map(o => lagosDay(o.routedAt)).sort()[0]
        : today;
    const from = f.from || firstDay;
    const to = f.to || today;
    const isAllDates = !f.from && !f.to;
    const label = isAllDates
        ? `All dates (${longDay(from)} to ${longDay(to)})`
        : `${longDay(from)} to ${f.to ? (f.to === today ? `${longDay(f.to)} (to date)` : longDay(f.to)) : `${longDay(today)} (to date)`}`;
    const semester = await semestersFor(from, to);

    const staffName = f.createdBy ? options.staff.find(s => s.id === f.createdBy)?.name || `User #${f.createdBy}` : '';
    const applied = [
        { label: 'From', value: f.from ? longDay(f.from) : 'Start of records' },
        { label: 'To', value: f.to ? longDay(f.to) : `${longDay(today)} (to date)` },
        { label: 'Expense type', value: f.category || 'All expense types' },
        { label: 'Department', value: f.department || 'All departments' },
        { label: 'Staff member', value: staffName || 'All staff' },
        { label: 'Status', value: f.status || (excludesRejected ? 'All statuses (excluding Rejected)' : 'All statuses') },
    ];

    return {
        finance,
        groups,
        totals: { count, amount: a / 100, paid: p / 100, balance: b / 100 },
        period: { from, to, label, isAllDates },
        semester,
        applied,
        options: { categories: finance.categories, ...options },
        excludesRejected,
    };
}

export { FINANCE_STATUSES };

/** The current (active) semester's dates, for the "This semester" shortcut. */
export async function getActiveSemester(): Promise<{ label: string; from: string; to: string } | null> {
    try {
        const rows = await query(`
            SELECT COALESCE(NULLIF(Description, ''), SemesterName, SemesterCode) AS label,
                   DATE_FORMAT(StartDate, '%Y-%m-%d') AS start_day, DATE_FORMAT(EndDate, '%Y-%m-%d') AS end_day
            FROM timetable_semester WHERE Status = 'active' ORDER BY StartDate DESC LIMIT 1
        `) as { label: string; start_day: string; end_day: string }[];
        return rows[0] ? { label: rows[0].label, from: rows[0].start_day, to: rows[0].end_day } : null;
    } catch (e) {
        console.error('getActiveSemester error:', e);
        return null;
    }
}

/** Query string for the same report (used by the export links). */
export function expenseReportQuery(f: FinanceReport['filters']) {
    const q = new URLSearchParams();
    if (f.from) q.set('from', f.from);
    if (f.to) q.set('to', f.to);
    if (f.category) q.set('category', f.category);
    if (f.department) q.set('department', f.department);
    if (f.createdBy) q.set('staff', String(f.createdBy));
    if (f.status) q.set('status', f.status);
    return q.toString();
}
