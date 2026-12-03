import ExcelJS from 'exceljs';
import type { HeadsReport } from '@/lib/imprest-heads-report';

// Excel version of the Individual Expenses Head Report (the PDF is pdf/ImprestHeadsPdf.tsx).

const NAVY = 'FF0B2A5B';
const SKY = 'FFDBE8F7';
const SKY_2 = 'FFC5DAF2';
const MONEY = '#,##0.00';

export async function imprestHeadsXlsx(r: HeadsReport, generatedBy: string, generatedAt: Date) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'CUA Internal Memo System';
    wb.created = generatedAt;
    const ws = wb.addWorksheet('Expenses Head Report', {
        pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
        views: [{ showGridLines: false }],
    });

    const semCols = [...r.semesters.map(sm => `Semester ${sm.code} (${sm.span}) (₦)`), ...(r.hasOther ? ['Other dates (₦)'] : [])];
    const lastCol = 2 + semCols.length + 2;
    ws.columns = [{ width: 6 }, { width: 46 }, ...semCols.map(() => ({ width: 22 })), { width: 20 }, { width: 12 }];

    const fill = (c: ExcelJS.Cell, argb: string) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };
    const line = (text: string, font: Partial<ExcelJS.Font>, bg?: string) => {
        const row = ws.addRow([text]);
        ws.mergeCells(row.number, 1, row.number, lastCol);
        row.getCell(1).font = font;
        row.getCell(1).alignment = { horizontal: 'center' };
        if (bg) fill(row.getCell(1), bg);
    };
    line('Cosmopolitan University Abuja (CUA)', { size: 16, bold: true, color: { argb: 'FFFFFFFF' } }, NAVY);
    line('A Private University (Limited by Guarantee)', { italic: true, color: { argb: 'FFFFFFFF' } }, NAVY);
    line('INDIVIDUAL EXPENSES HEAD REPORT', { size: 14, bold: true, color: { argb: NAVY } }, SKY);
    line(`For the Period: ${r.period.label} (${r.period.semesterList})`, { bold: true, color: { argb: NAVY } }, SKY);
    ws.addRow([]);

    const head = ws.addRow(['S/N', 'Expenses Head', ...semCols, 'Total (₦)', '% of Total']);
    head.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; fill(c, NAVY); c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    head.height = 34;

    const nums = (row: ExcelJS.Row) => {
        for (let i = 3; i <= lastCol - 1; i++) row.getCell(i).numFmt = MONEY;
        row.getCell(lastCol).numFmt = '0.0"%"';
    };
    for (const sec of r.sections) {
        const band = ws.addRow([`${sec.key}. ${sec.title}`]);
        ws.mergeCells(band.number, 1, band.number, lastCol);
        band.getCell(1).font = { bold: true, color: { argb: NAVY } };
        fill(band.getCell(1), SKY);
        for (const row of sec.rows) nums(ws.addRow([row.sn, row.head, ...row.bySemester, row.total, row.percent]));
        const sub = ws.addRow(['', `Total ${sec.title} (${sec.key})`, ...sec.bySemester, sec.total, sec.percent]);
        nums(sub);
        sub.eachCell({ includeEmpty: true }, c => { c.font = { bold: true }; fill(c, SKY_2); });
    }
    const grand = ws.addRow(['', `Grand Total (${r.sections.map(x => x.key).join(' + ')})`, ...r.grand.bySemester, r.grand.total, r.grand.total > 0 ? 100 : 0]);
    nums(grand);
    grand.eachCell({ includeEmpty: true }, c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; fill(c, NAVY); });

    ws.addRow([]);
    const sumHead = ws.addRow(['', 'Report Summary']);
    sumHead.getCell(2).font = { bold: true, color: { argb: NAVY }, size: 12 };
    for (const sec of r.sections) {
        const row = ws.addRow(['', `Total ${sec.title}`, sec.total, `(${sec.percent.toFixed(1)}%)`]);
        row.getCell(3).numFmt = MONEY;
    }
    const gt = ws.addRow(['', 'Grand Total Expenses', r.grand.total, r.grand.total > 0 ? '(100.0%)' : '(0.0%)']);
    gt.getCell(3).numFmt = MONEY;
    gt.font = { bold: true };

    ws.addRow([]);
    const obsHead = ws.addRow(['', 'Key Observations']);
    obsHead.getCell(2).font = { bold: true, color: { argb: NAVY }, size: 12 };
    for (const o of r.observations) {
        const row = ws.addRow(['', `• ${o}`]);
        ws.mergeCells(row.number, 2, row.number, lastCol);
    }
    ws.addRow([]);
    const foot = ws.addRow(['', `Prepared by ${generatedBy} on ${generatedAt.toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })}`]);
    foot.getCell(2).font = { italic: true, size: 9, color: { argb: 'FF4F6A8F' } };

    return Buffer.from(await wb.xlsx.writeBuffer());
}
