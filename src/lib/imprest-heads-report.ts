import { query } from '@/lib/db';
import { IMPREST_EXPENSE_SECTIONS } from '@/lib/imprest-categories';

// Individual Expenses Head Report (imprest): what holders spent on each expense head,
// one column per semester in the period, with section subtotals, grand total and % of total.
// Layout follows the Accountant's template: docs/resources/Expenses Head Report PER SEMESTER.pdf
// Money is summed in kobo (integers) so totals never pick up rounding errors.

export interface HeadsReportSemester {
    code: string;
    description: string;
    from: string;  // YYYY-MM-DD
    to: string;    // YYYY-MM-DD (capped at the day before the next semester starts)
    span: string;  // e.g. "Sep – Dec 2026"
}

export interface HeadsReportRow {
    sn: number;
    head: string;
    bySemester: number[]; // naira, same order as semesters (+ "other" when present)
    total: number;
    percent: number;      // of the grand total
}

export interface HeadsReportSection {
    key: string;
    title: string;
    rows: HeadsReportRow[];
    bySemester: number[];
    total: number;
    percent: number;
}

export interface HeadsReport {
    period: { from: string; to: string; label: string; semesterList: string };
    semesters: HeadsReportSemester[];
    /** spending dated before the first semester in the calendar (rare; shown only when non-zero) */
    hasOther: boolean;
    sections: HeadsReportSection[];
    grand: { bySemester: number[]; total: number };
    entries: number;
    observations: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDay = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const shortMonth = (ymd: string) => MONTHS[Number(ymd.slice(5, 7)) - 1].slice(0, 3);
const dayBefore = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};
const naira = (n: number) => `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const todayLagos = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());

/** Academic session (1 September – 31 August) containing the given day. */
export function academicSession(ymd: string, offset = 0) {
    const y = Number(ymd.slice(0, 4));
    const start = (ymd.slice(5) >= '09-01' ? y : y - 1) + offset;
    return { from: `${start}-09-01`, to: `${start + 1}-08-31` };
}

const joinList = (items: string[]) =>
    items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`;

export async function getImprestHeadsReport(input: { from?: string; to?: string } = {}): Promise<HeadsReport> {
    const session = academicSession(todayLagos());
    let from = input.from && DATE_RE.test(input.from) ? input.from : session.from;
    let to = input.to && DATE_RE.test(input.to) ? input.to : session.to;
    if (from > to) [from, to] = [to, from];

    const [calendar, spending] = await Promise.all([
        query(`
            SELECT SemesterCode AS code, COALESCE(NULLIF(Description, ''), SemesterName, SemesterCode) AS description,
                   DATE_FORMAT(StartDate, '%Y-%m-%d') AS start_day, DATE_FORMAT(EndDate, '%Y-%m-%d') AS end_day
            FROM timetable_semester
            ORDER BY StartDate ASC
        `) as Promise<{ code: string; description: string; start_day: string; end_day: string }[]>,
        query(`
            SELECT DATE_FORMAT(e.expense_date, '%Y-%m-%d') AS day, e.category, SUM(e.amount) AS total, COUNT(*) AS n
            FROM memo_imprest_expenses e
            WHERE e.expense_date BETWEEN ? AND ?
              AND e.status = 'Approved'   -- only spending the Accountant has accepted
            GROUP BY day, e.category
        `, [from, to]) as Promise<{ day: string; category: string; total: string; n: number }[]>,
    ]);

    // A semester's spending runs until the day before the next one starts ("reach"), so gaps
    // in the calendar are covered. The heading shows its own end date, capped at that day
    // (one entry in the calendar ends years late).
    const semesters: HeadsReportSemester[] = calendar
        .map((s, i) => {
            const next = calendar[i + 1];
            const reach = next ? dayBefore(next.start_day) : s.end_day;
            return { ...s, reach, shown: s.end_day < reach ? s.end_day : reach };
        })
        .filter(s => s.start_day <= to && s.reach >= from)
        .map(s => ({
            code: s.code,
            description: s.description,
            from: s.start_day,
            to: s.shown,
            span: s.start_day.slice(0, 4) === s.shown.slice(0, 4)
                ? `${shortMonth(s.start_day)} – ${shortMonth(s.shown)} ${s.shown.slice(0, 4)}`
                : `${shortMonth(s.start_day)} ${s.start_day.slice(0, 4)} – ${shortMonth(s.shown)} ${s.shown.slice(0, 4)}`,
        }));

    // Which column a day belongs to: the latest semester that started on or before it
    const colOf = (day: string) => {
        let idx = -1;
        semesters.forEach((s, i) => { if (s.from <= day) idx = i; });
        return idx; // -1: before the first semester in the period
    };

    const width = semesters.length + 1; // last slot: "other dates"
    const allHeads: string[] = IMPREST_EXPENSE_SECTIONS.flatMap(s => [...s.heads]);
    const fallbackHead = allHeads[allHeads.length - 1]; // "Other Operating Expenses"
    const cells = new Map<string, number[]>(allHeads.map(h => [h, new Array(width).fill(0)]));
    let entries = 0;
    for (const r of spending) {
        const head = cells.has(r.category) ? r.category : fallbackHead;
        const col = colOf(r.day);
        cells.get(head)![col === -1 ? width - 1 : col] += Math.round(Number(r.total) * 100);
        entries += Number(r.n) || 0;
    }

    const hasOther = allHeads.some(h => cells.get(h)![width - 1] !== 0);
    const cols = hasOther ? width : width - 1;
    const sum = (rows: number[][]) => Array.from({ length: cols }, (_, i) => rows.reduce((t, r) => t + r[i], 0));
    const grandK = sum(allHeads.map(h => cells.get(h)!));
    const grandTotalK = grandK.reduce((a, b) => a + b, 0);

    let sn = 0;
    const sections: HeadsReportSection[] = IMPREST_EXPENSE_SECTIONS.map(sec => {
        const rowsK = sec.heads.map(h => cells.get(h)!.slice(0, cols));
        const rows = sec.heads.map((head, i) => {
            const totalK = rowsK[i].reduce((a, b) => a + b, 0);
            return { sn: ++sn, head, bySemester: rowsK[i].map(k => k / 100), total: totalK / 100, percent: pct(totalK, grandTotalK) };
        });
        const secK = sum(rowsK);
        const secTotalK = secK.reduce((a, b) => a + b, 0);
        return { key: sec.key, title: sec.title, rows, bySemester: secK.map(k => k / 100), total: secTotalK / 100, percent: pct(secTotalK, grandTotalK) };
    });

    const grandTotal = grandTotalK / 100;
    const observations: string[] = [];
    if (grandTotal === 0) {
        observations.push('No imprest spending has been recorded for this period.');
    } else {
        const [hostel, other] = sections;
        const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); // "Hostel expenses"
        observations.push(`${sentence(hostel.title)} amounted to ${naira(hostel.total)}, representing ${hostel.percent}% of total expenses.`);
        if (other) observations.push(`${sentence(other.title)} totalled ${naira(other.total)} (${other.percent}%).`);
        const top = sections.flatMap(s => s.rows).sort((a, b) => b.total - a.total)[0];
        observations.push(`The largest expense head was ${top.head} at ${naira(top.total)} (${top.percent}%).`);
        observations.push(`Overall expenses for the period amounted to ${naira(grandTotal)}, from ${entries} recorded expense${entries === 1 ? '' : 's'}.`);
    }

    const semesterList = semesters.length ? `Semester ${joinList(semesters.map(s => s.code))}` : 'No semester in the calendar';
    return {
        period: { from, to, label: `${longDay(from)} – ${longDay(to)}`, semesterList },
        semesters,
        hasOther,
        sections,
        grand: { bySemester: grandK.map(k => k / 100), total: grandTotal },
        entries,
        observations,
    };
}
