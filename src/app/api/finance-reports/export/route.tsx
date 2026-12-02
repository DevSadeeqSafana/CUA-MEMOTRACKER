import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { auth } from '@/auth';
import { query } from '@/lib/db';
import { canViewFinanceReports } from '@/lib/finance-report';
import { getExpenseReport, type ExpenseReport } from '@/lib/expense-report';
import { fileStem, toCsv, toXlsx } from '@/lib/expense-report-export';
import ExpenseReportPdf from '@/lib/pdf/ExpenseReportPdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/finance-reports/export?format=pdf|xlsx|csv&from=&to=&category=&department=&staff=&status=
// The Expense Report by Category with the same filters as the Finance Reports page.

async function generatedByName(userId: number, fallback: string) {
    const rows = await query(`
        SELECT COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) AS name
        FROM memo_system_users u LEFT JOIN hr_staff hs ON hs.StaffID = u.staff_id WHERE u.id = ? LIMIT 1
    `, [userId]) as { name: string }[];
    return rows[0]?.name || fallback;
}

// Built outside the request's try/catch (JSX there would hide render errors from error boundaries)
const pdfDocument = (report: ExpenseReport, generatedBy: string, generatedAt: Date) =>
    <ExpenseReportPdf report={report} generatedBy={generatedBy} generatedAt={generatedAt} />;

export async function GET(request: Request) {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canViewFinanceReports(session)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });

    const sp = new URL(request.url).searchParams;
    const fmt = sp.get('format');
    if (fmt !== 'pdf' && fmt !== 'xlsx' && fmt !== 'csv') return NextResponse.json({ error: 'Choose pdf, xlsx or csv' }, { status: 400 });

    try {
        const report = await getExpenseReport({
            from: sp.get('from') || '', to: sp.get('to') || '', category: sp.get('category') || '',
            department: sp.get('department') || '', staff: sp.get('staff') || '', status: sp.get('status') || '',
        });
        const generatedAt = new Date();
        const generatedBy = await generatedByName(parseInt(session.user.id), session.user.name || 'Finance');
        const stem = fileStem(report);

        let body: Uint8Array | string;
        let type: string;
        if (fmt === 'pdf') {
            body = new Uint8Array(await renderToBuffer(pdfDocument(report, generatedBy, generatedAt)));
            type = 'application/pdf';
        } else if (fmt === 'xlsx') {
            body = new Uint8Array(await toXlsx(report, generatedBy, generatedAt));
            type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        } else {
            body = toCsv(report);
            type = 'text/csv; charset=utf-8';
        }

        return new NextResponse(body as BodyInit, {
            headers: {
                'Content-Type': type,
                'Content-Disposition': `${fmt === 'pdf' ? 'inline' : 'attachment'}; filename="${stem}.${fmt}"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch (e) {
        console.error('Expense report export error:', e);
        return NextResponse.json({ error: "We couldn't create the report. Please try again." }, { status: 500 });
    }
}
