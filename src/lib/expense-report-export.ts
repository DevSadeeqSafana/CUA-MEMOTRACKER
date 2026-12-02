import ExcelJS from 'exceljs';
import { Parser } from 'json2csv';
import { lagosDay, type ExpenseLine, type ExpenseReport } from '@/lib/expense-report';

// Excel and CSV versions of the Expense Report by Category (the PDF is ExpenseReportPdf.tsx).

const MONEY = '#,##0.00';
const NAVY = 'FF0B2A5B';
const BAND = 'FFF4F7FB';

export function fileStem(r: ExpenseReport) {
    return `Expense_Report_${r.period.from}_to_${r.period.to}`;
}

export async function toXlsx(r: ExpenseReport, generatedBy: string, generatedAt: Date) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CUA Internal Memo System';
    wb.created = generatedAt;

    const ws = wb.addWorksheet('Expense Report', {
        pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
        views: [{ showGridLines: false }],
    });
    ws.columns = [
        { width: 6 }, { width: 12 }, { width: 22 }, { width: 46 }, { width: 26 }, { width: 24 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 },
    ];
    const lastCol = 10;
    const merge = (row: number) => ws.mergeCells(row, 1, row, lastCol);

    // Heading
    let row = 1;
    ws.getCell(row, 1).value = 'Cosmopolitan University, Abuja';
    ws.getCell(row, 1).font = { name: 'Calibri', size: 16, bold: true, color: { argb: NAVY } };
    merge(row++);
    ws.getCell(row, 1).value = 'Bursary · Office of the University Accountant';
    ws.getCell(row, 1).font = { size: 10, color: { argb: 'FF4F6A8F' } };
    merge(row++);
    row++;
    ws.getCell(row, 1).value = 'EXPENSE REPORT BY CATEGORY';
    ws.getCell(row, 1).font = { size: 14, bold: true, color: { argb: NAVY } };
    merge(row++);
    for (const [label, value] of [['Period', r.period.label], ['Semester', r.semester], ...r.applied.map(a => [a.label, a.value]), ['Prepared by', generatedBy], ['Date printed', generatedAt.toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })]]) {
        ws.getCell(row, 1).value = `${label}:`;
        ws.getCell(row, 1).font = { bold: true, color: { argb: 'FF4F6A8F' } };
        ws.mergeCells(row, 1, row, 2);
        ws.getCell(row, 3).value = value;
        ws.mergeCells(row, 3, row, lastCol);
        row++;
    }
    row++;

    const header = (cells: string[]) => {
        const r0 = ws.getRow(row++);
        r0.values = cells;
        r0.eachCell(c => {
            c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
            c.alignment = { vertical: 'middle' };
        });
        return r0;
    };
    const money = (r0: ExcelJS.Row, cols: number[]) => cols.forEach(c => { r0.getCell(c).numFmt = MONEY; r0.getCell(c).alignment = { horizontal: 'right' }; });
    const band = (r0: ExcelJS.Row, bold = true) => r0.eachCell({ includeEmpty: true }, c => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BAND } };
        if (bold) c.font = { bold: true, color: { argb: NAVY } };
    });

    // Summary
    ws.getCell(row, 1).value = 'Summary by Expense Type';
    ws.getCell(row, 1).font = { size: 12, bold: true, color: { argb: NAVY } };
    row++;
    header(['S/N', 'Expense type', '', '', '', '', 'Memos', 'Amount (NGN)', 'Amount paid (NGN)', 'Balance (NGN)']);
    r.groups.forEach((g, i) => {
        const r0 = ws.getRow(row);
        r0.values = [i + 1, g.category, '', '', '', '', g.lines.length, g.amount, g.paid, g.balance];
        ws.mergeCells(row, 2, row, 6);
        money(r0, [8, 9, 10]);
        row++;
    });
    {
        const r0 = ws.getRow(row);
        r0.values = ['', 'GRAND TOTAL', '', '', '', '', r.totals.count, r.totals.amount, r.totals.paid, r.totals.balance];
        ws.mergeCells(row, 2, row, 6);
        money(r0, [8, 9, 10]);
        band(r0);
        row += 2;
    }

    // Detail by category
    ws.getCell(row, 1).value = 'Expenses by Category';
    ws.getCell(row, 1).font = { size: 12, bold: true, color: { argb: NAVY } };
    row++;
    header(['S/N', 'Date', 'Reference', 'Description', 'Requested by', 'Department', 'Status', 'Amount (NGN)', 'Amount paid (NGN)', 'Balance (NGN)']);
    let sn = 0;
    for (const g of r.groups) {
        const cat = ws.getRow(row);
        cat.getCell(1).value = `${g.category} (${g.lines.length} memo${g.lines.length === 1 ? '' : 's'})`;
        ws.mergeCells(row, 1, row, lastCol);
        band(cat);
        row++;
        for (const l of g.lines) {
            const [y, m, d] = lagosDay(l.date).split('-').map(Number);
            const r0 = ws.getRow(row++);
            r0.values = [++sn, new Date(Date.UTC(y, m - 1, d)), l.reference || '', l.title, l.initiatedBy, l.department, l.status, l.amount, l.paid, l.balance];
            r0.getCell(2).numFmt = 'dd/mm/yyyy';
            r0.getCell(4).alignment = { wrapText: true, vertical: 'top' };
            money(r0, [8, 9, 10]);
        }
        const sub = ws.getRow(row);
        sub.values = ['', `Total: ${g.category}`, '', '', '', '', '', g.amount, g.paid, g.balance];
        ws.mergeCells(row, 2, row, 7);
        money(sub, [8, 9, 10]);
        sub.eachCell(c => { c.font = { bold: true }; c.border = { top: { style: 'thin', color: { argb: 'FFB9C6D8' } } }; });
        row++;
    }
    {
        const r0 = ws.getRow(row);
        r0.values = ['', `GRAND TOTAL (${r.totals.count} memos)`, '', '', '', '', '', r.totals.amount, r.totals.paid, r.totals.balance];
        ws.mergeCells(row, 2, row, 7);
        money(r0, [8, 9, 10]);
        r0.eachCell(c => {
            c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
        });
        row += 2;
    }
    ws.getCell(row, 1).value = `Dates are the dates memos were sent to the Accountant.${r.excludesRejected ? ' Rejected memos are not included.' : ''}`;
    ws.getCell(row, 1).font = { italic: true, size: 9, color: { argb: 'FF4F6A8F' } };
    merge(row);

    return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Memo report CSV: one row per memo, with the same rows and order as the PDF and Excel.
 * Keeps every column of the original Finance Reports CSV, in its original order,
 * plus "Requested by" (the staff member who raised the memo).
 */
export function toCsv(r: ExpenseReport) {
    type CsvRow = ExpenseLine & { category: string; day: string };
    const rows: CsvRow[] = r.groups.flatMap(g => g.lines.map(l => ({ category: g.category, ...l, day: lagosDay(l.date) })));
    const money = (k: 'amount' | 'paid' | 'balance') => (x: CsvRow) => x[k].toFixed(2);
    const parser = new Parser<CsvRow>({
        fields: [
            { label: 'Reference', value: 'reference' },
            { label: 'Memo Title', value: 'title' },
            { label: 'Department', value: 'department' },
            { label: 'Requested by', value: 'initiatedBy' },
            { label: 'Budget Category', value: 'category' },
            { label: 'Payee', value: 'payee' },
            { label: 'Status', value: 'status' },
            { label: 'Expected (NGN)', value: money('amount') },
            { label: 'Paid (NGN)', value: money('paid') },
            { label: 'Outstanding (NGN)', value: money('balance') },
            { label: 'Payments', value: 'paymentCount' },
            { label: 'Sent to Accountant', value: 'day' },
            { label: 'Days in Queue', value: 'daysInQueue' },
        ],
    });
    // Byte-order mark so Excel reads the UTF-8 text (names with accents) correctly
    return '\uFEFF' + parser.parse(rows);
}
