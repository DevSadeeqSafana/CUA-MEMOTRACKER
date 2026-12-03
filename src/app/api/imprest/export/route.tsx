import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { auth } from '@/auth';
import { query } from '@/lib/db';
import { canViewFinanceReports } from '@/lib/finance-report';
import { getImprestHeadsReport, type HeadsReport } from '@/lib/imprest-heads-report';
import { imprestHeadsXlsx } from '@/lib/imprest-heads-export';
import ImprestHeadsPdf from '@/lib/pdf/ImprestHeadsPdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/imprest/export?format=pdf|xlsx&from=YYYY-MM-DD&to=YYYY-MM-DD
// Individual Expenses Head Report for imprest spending (Finance, VC and administrators).

async function generatedByName(userId: number, fallback: string) {
    const rows = await query(`
        SELECT COALESCE(CONCAT(hs.FirstName, ' ', IFNULL(CONCAT(hs.MiddleName, ' '), ''), hs.Surname), u.username) AS name
        FROM memo_system_users u LEFT JOIN hr_staff hs ON hs.StaffID = u.staff_id WHERE u.id = ? LIMIT 1
    `, [userId]) as { name: string }[];
    return rows[0]?.name || fallback;
}

// Built outside the request's try/catch (JSX there would hide render errors from error boundaries)
const pdfDocument = (report: HeadsReport, generatedBy: string, generatedAt: Date) =>
    <ImprestHeadsPdf report={report} generatedBy={generatedBy} generatedAt={generatedAt} />;

export async function GET(request: Request) {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canViewFinanceReports(session)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });

    const sp = new URL(request.url).searchParams;
    const fmt = sp.get('format');
    if (fmt !== 'pdf' && fmt !== 'xlsx') return NextResponse.json({ error: 'Choose pdf or xlsx' }, { status: 400 });

    try {
        const report = await getImprestHeadsReport({ from: sp.get('from') || '', to: sp.get('to') || '' });
        const generatedAt = new Date();
        const generatedBy = await generatedByName(parseInt(session.user.id), session.user.name || 'Finance');
        const stem = `Imprest_Expenses_Head_Report_${report.period.from}_to_${report.period.to}`;
        const body = fmt === 'pdf'
            ? new Uint8Array(await renderToBuffer(pdfDocument(report, generatedBy, generatedAt)))
            : new Uint8Array(await imprestHeadsXlsx(report, generatedBy, generatedAt));
        return new NextResponse(body as BodyInit, {
            headers: {
                'Content-Type': fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `${fmt === 'pdf' ? 'inline' : 'attachment'}; filename="${stem}.${fmt}"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch (e) {
        console.error('Imprest heads export error:', e);
        return NextResponse.json({ error: "We couldn't create the report. Please try again." }, { status: 500 });
    }
}
