import path from 'path';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { format } from 'date-fns';
import './fonts';
import { lagosDay, longDay, type ExpenseReport } from '@/lib/expense-report';

// Expense Report by Category: an A4 landscape document Finance can forward as it is.
// Letterhead and palette match the official memo PDF (MemoPdf.tsx).

const LOGO_PATH = path.join(process.cwd(), 'public', 'CUALogo.png');
const NAVY = '#0b2a5b';
const GOLD = '#e3ac3a';
const MUTED = '#4f6a8f';
const RULE = '#dbe3ee';
const BAND = '#f4f7fb';

// Column widths of the detail table (landscape A4: ~770pt of content width)
const COLS = { sn: 26, date: 62, ref: 92, desc: 0, by: 108, dept: 96, status: 72, amount: 78, paid: 78 };

const s = StyleSheet.create({
    page: { paddingTop: 30, paddingBottom: 54, paddingHorizontal: 36, fontFamily: 'Inter', fontSize: 8.5, color: '#1e293b' },

    letterhead: { flexDirection: 'row', alignItems: 'center', paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: GOLD },
    logoRing: { width: 52, height: 52, borderRadius: 26, backgroundColor: GOLD, padding: 2.5, marginRight: 12 },
    logo: { width: 47, height: 47, borderRadius: 23.5 },
    uni: { fontFamily: 'Source Serif 4', fontSize: 16, color: NAVY, lineHeight: 1.2 },
    office: { fontSize: 7.5, color: MUTED, letterSpacing: 1.6, marginTop: 2 },
    headRight: { marginLeft: 'auto', alignItems: 'flex-end' },
    headRightText: { fontSize: 7.5, color: MUTED, lineHeight: 1.45 },

    titleBlock: { marginTop: 12, marginBottom: 10 },
    title: { fontFamily: 'Source Serif 4', fontWeight: 600, fontSize: 15, color: NAVY, letterSpacing: 0.3 },
    periodLine: { flexDirection: 'row', marginTop: 4 },
    periodLabel: { fontSize: 8, fontWeight: 700, color: MUTED, letterSpacing: 1, width: 70 },
    periodValue: { fontSize: 9, fontWeight: 600, color: NAVY },

    params: { borderWidth: 1, borderColor: RULE, borderRadius: 6, flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
    param: { width: '33.33%', paddingVertical: 5, paddingHorizontal: 9 },
    paramLabel: { fontSize: 6.5, fontWeight: 700, color: MUTED, letterSpacing: 1.2 },
    paramValue: { fontSize: 8.5, fontWeight: 600, color: '#0f172a', marginTop: 1.5 },

    sectionTitle: { fontFamily: 'Source Serif 4', fontWeight: 600, fontSize: 11.5, color: NAVY, marginTop: 6, marginBottom: 6 },

    table: { borderWidth: 1, borderColor: RULE },
    thead: { flexDirection: 'row', backgroundColor: NAVY },
    th: { fontSize: 6.8, fontWeight: 700, color: '#ffffff', letterSpacing: 0.6, paddingVertical: 5, paddingHorizontal: 5 },
    tr: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: RULE },
    trAlt: { backgroundColor: '#fafbfd' },
    td: { fontSize: 8, paddingVertical: 4.5, paddingHorizontal: 5, lineHeight: 1.3 },
    num: { textAlign: 'right' },
    catBand: { flexDirection: 'row', backgroundColor: BAND, borderTopWidth: 1, borderTopColor: RULE, paddingVertical: 5, paddingHorizontal: 6 },
    catName: { fontSize: 9, fontWeight: 700, color: NAVY },
    catMeta: { fontSize: 7.5, color: MUTED, marginLeft: 8, paddingTop: 1 },
    subtotal: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#b9c6d8', backgroundColor: BAND },
    grand: { flexDirection: 'row', backgroundColor: NAVY },
    grandText: { color: '#ffffff', fontWeight: 700 },
    bold: { fontWeight: 700 },

    note: { fontSize: 7.5, color: MUTED, marginTop: 8, lineHeight: 1.4 },

    signRow: { flexDirection: 'row', marginTop: 28, justifyContent: 'space-between' },
    signBox: { width: 220 },
    signLine: { borderBottomWidth: 1, borderBottomColor: '#94a3b8', height: 26, marginBottom: 4 },
    signLabel: { fontSize: 7, fontWeight: 700, color: MUTED, letterSpacing: 1.2 },
    signName: { fontSize: 8.5, color: '#0f172a', marginTop: 2 },

    footer: { position: 'absolute', bottom: 22, left: 36, right: 36, borderTopWidth: 1, borderTopColor: RULE, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between' },
    footerText: { fontSize: 7, color: '#94a3b8' },
});

const naira = (n: number) => `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const shortDay = (iso: string) => {
    const [y, m, d] = lagosDay(iso).split('-');
    return `${d}/${m}/${y}`;
};
const w = (width: number) => (width ? { width } : { flex: 1 });

function DetailHeader() {
    return (
        <View style={s.thead}>
            <Text style={[s.th, w(COLS.sn)]}>S/N</Text>
            <Text style={[s.th, w(COLS.date)]}>DATE</Text>
            <Text style={[s.th, w(COLS.ref)]}>REFERENCE</Text>
            <Text style={[s.th, w(COLS.desc)]}>DESCRIPTION</Text>
            <Text style={[s.th, w(COLS.by)]}>REQUESTED BY</Text>
            <Text style={[s.th, w(COLS.dept)]}>DEPARTMENT</Text>
            <Text style={[s.th, w(COLS.status)]}>STATUS</Text>
            <Text style={[s.th, w(COLS.amount), s.num]}>AMOUNT</Text>
            <Text style={[s.th, w(COLS.paid), s.num]}>AMOUNT PAID</Text>
        </View>
    );
}

export interface ExpenseReportPdfProps {
    report: ExpenseReport;
    generatedBy: string;
    generatedAt: Date;
}

export default function ExpenseReportPdf({ report, generatedBy, generatedAt }: ExpenseReportPdfProps) {
    const { groups, totals, period, semester, applied } = report;
    // Serial numbers run on across categories: the first line of each group continues the count
    const firstSn = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.lines.length, 0) + 1);

    return (
        <Document
            title={`Expense Report by Category, ${period.label}`}
            author="Cosmopolitan University Abuja"
            subject="Expense Report by Category"
            creator="CUA Internal Memo System"
        >
            <Page size="A4" orientation="landscape" style={s.page}>
                <View style={s.footer} fixed>
                    <Text style={s.footerText}>{`Expense Report by Category  ·  ${period.label}  ·  Generated by ${generatedBy} on ${format(generatedAt, 'd MMM yyyy, HH:mm')}`}</Text>
                    <Text style={s.footerText} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
                </View>

                {/* Letterhead */}
                <View style={s.letterhead}>
                    <View style={s.logoRing}>
                        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
                        <Image src={LOGO_PATH} style={s.logo} />
                    </View>
                    <View>
                        <Text style={s.uni}>Cosmopolitan University, Abuja</Text>
                        <Text style={s.office}>BURSARY  ·  OFFICE OF THE UNIVERSITY ACCOUNTANT</Text>
                    </View>
                    <View style={s.headRight}>
                        <Text style={s.headRightText}>{`Date printed: ${format(generatedAt, 'd MMMM yyyy')}`}</Text>
                        <Text style={s.headRightText}>{`Prepared by: ${generatedBy}`}</Text>
                    </View>
                </View>

                {/* Heading, reporting period and semester */}
                <View style={s.titleBlock}>
                    <Text style={s.title}>EXPENSE REPORT BY CATEGORY</Text>
                    <View style={s.periodLine}>
                        <Text style={s.periodLabel}>PERIOD</Text>
                        <Text style={s.periodValue}>{period.label}</Text>
                    </View>
                    <View style={s.periodLine}>
                        <Text style={s.periodLabel}>SEMESTER</Text>
                        <Text style={s.periodValue}>{semester}</Text>
                    </View>
                </View>

                {/* Filters used */}
                <View style={s.params}>
                    {applied.map(a => (
                        <View key={a.label} style={s.param}>
                            <Text style={s.paramLabel}>{a.label.toUpperCase()}</Text>
                            <Text style={s.paramValue}>{a.value}</Text>
                        </View>
                    ))}
                </View>

                {/* Summary by category */}
                <Text style={s.sectionTitle}>Summary by Expense Type</Text>
                <View style={s.table}>
                    <View style={s.thead}>
                        <Text style={[s.th, w(COLS.sn)]}>S/N</Text>
                        <Text style={[s.th, { flex: 1 }]}>EXPENSE TYPE</Text>
                        <Text style={[s.th, w(90), s.num]}>MEMOS</Text>
                        <Text style={[s.th, w(110), s.num]}>AMOUNT</Text>
                        <Text style={[s.th, w(110), s.num]}>AMOUNT PAID</Text>
                        <Text style={[s.th, w(110), s.num]}>BALANCE</Text>
                    </View>
                    {groups.length === 0 && (
                        <View style={s.tr}><Text style={[s.td, { flex: 1, color: MUTED }]}>No expenses match these filters.</Text></View>
                    )}
                    {groups.map((g, i) => (
                        <View key={g.category} style={[s.tr, i % 2 ? s.trAlt : {}]} wrap={false}>
                            <Text style={[s.td, w(COLS.sn)]}>{i + 1}</Text>
                            <Text style={[s.td, { flex: 1 }]}>{g.category}</Text>
                            <Text style={[s.td, w(90), s.num]}>{g.lines.length}</Text>
                            <Text style={[s.td, w(110), s.num]}>{naira(g.amount)}</Text>
                            <Text style={[s.td, w(110), s.num]}>{naira(g.paid)}</Text>
                            <Text style={[s.td, w(110), s.num]}>{naira(g.balance)}</Text>
                        </View>
                    ))}
                    <View style={s.grand} wrap={false}>
                        <Text style={[s.td, s.grandText, { flex: 1, paddingLeft: COLS.sn + 5 }]}>GRAND TOTAL</Text>
                        <Text style={[s.td, s.grandText, w(90), s.num]}>{totals.count}</Text>
                        <Text style={[s.td, s.grandText, w(110), s.num]}>{naira(totals.amount)}</Text>
                        <Text style={[s.td, s.grandText, w(110), s.num]}>{naira(totals.paid)}</Text>
                        <Text style={[s.td, s.grandText, w(110), s.num]}>{naira(totals.balance)}</Text>
                    </View>
                </View>

                {/* Detail, grouped by category */}
                {groups.length > 0 && (
                    <>
                        <Text style={[s.sectionTitle, { marginTop: 16 }]} minPresenceAhead={60}>Expenses by Category</Text>
                        <View style={s.table}>
                            <DetailHeader />
                            {groups.map((g, gi) => (
                                <View key={g.category}>
                                    <View style={s.catBand} wrap={false} minPresenceAhead={40}>
                                        <Text style={s.catName}>{g.category}</Text>
                                        <Text style={s.catMeta}>{`${g.lines.length} memo${g.lines.length === 1 ? '' : 's'}`}</Text>
                                    </View>
                                    {g.lines.map((l, i) => (
                                            <View key={l.processingId} style={[s.tr, i % 2 ? s.trAlt : {}]} wrap={false}>
                                                <Text style={[s.td, w(COLS.sn)]}>{firstSn[gi] + i}</Text>
                                                <Text style={[s.td, w(COLS.date)]}>{shortDay(l.date)}</Text>
                                                <Text style={[s.td, w(COLS.ref)]}>{l.reference || '—'}</Text>
                                                <Text style={[s.td, w(COLS.desc)]}>{l.title}</Text>
                                                <Text style={[s.td, w(COLS.by)]}>{l.initiatedBy}</Text>
                                                <Text style={[s.td, w(COLS.dept)]}>{l.department}</Text>
                                                <Text style={[s.td, w(COLS.status)]}>{l.status}</Text>
                                                <Text style={[s.td, w(COLS.amount), s.num]}>{naira(l.amount)}</Text>
                                                <Text style={[s.td, w(COLS.paid), s.num]}>{naira(l.paid)}</Text>
                                            </View>
                                    ))}
                                    <View style={s.subtotal} wrap={false}>
                                        <Text style={[s.td, s.bold, { flex: 1, paddingLeft: COLS.sn + 5 }]}>{`Total: ${g.category}`}</Text>
                                        <Text style={[s.td, s.bold, w(COLS.amount), s.num]}>{naira(g.amount)}</Text>
                                        <Text style={[s.td, s.bold, w(COLS.paid), s.num]}>{naira(g.paid)}</Text>
                                    </View>
                                </View>
                            ))}
                            <View style={s.grand} wrap={false}>
                                <Text style={[s.td, s.grandText, { flex: 1, paddingLeft: COLS.sn + 5 }]}>{`GRAND TOTAL (${totals.count} memo${totals.count === 1 ? '' : 's'})`}</Text>
                                <Text style={[s.td, s.grandText, w(COLS.amount), s.num]}>{naira(totals.amount)}</Text>
                                <Text style={[s.td, s.grandText, w(COLS.paid), s.num]}>{naira(totals.paid)}</Text>
                            </View>
                        </View>
                    </>
                )}

                <Text style={s.note}>
                    {`Dates are the dates memos were sent to the Accountant (${longDay(period.from)} to ${longDay(period.to)}). Amount is the total the Accountant set on each memo, or the memo's budget items if none was set; amount paid is the sum of payment vouchers recorded.${report.excludesRejected ? ' Rejected memos are not included.' : ''}`}
                </Text>

                {/* Sign-off */}
                <View style={s.signRow} wrap={false}>
                    {[
                        ['PREPARED BY', generatedBy],
                        ['CHECKED BY', ''],
                        ['APPROVED BY', ''],
                    ].map(([label, name]) => (
                        <View key={label} style={s.signBox}>
                            <View style={s.signLine} />
                            <Text style={s.signLabel}>{label}</Text>
                            <Text style={s.signName}>{name || 'Name, signature and date'}</Text>
                        </View>
                    ))}
                </View>
            </Page>
        </Document>
    );
}
