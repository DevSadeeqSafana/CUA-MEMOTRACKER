import path from 'path';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { format } from 'date-fns';
import './fonts';
import type { HeadsReport } from '@/lib/imprest-heads-report';

// Individual Expenses Head Report (imprest), laid out like the Accountant's template:
// docs/resources/Expenses Head Report PER SEMESTER.pdf (A4 landscape).

const LOGO_PATH = path.join(process.cwd(), 'public', 'CUALogo.png');
const NAVY = '#0b2a5b';
const NAVY_2 = '#123a78';
const SKY = '#dbe8f7';     // title band, section rows
const SKY_2 = '#c5daf2';   // subtotal rows
const RULE = '#c9d6e6';
const INK = '#0f172a';

const s = StyleSheet.create({
    page: { paddingTop: 16, paddingBottom: 30, paddingHorizontal: 26, fontFamily: 'Inter', fontSize: 8.5, color: INK },

    banner: { flexDirection: 'row', alignItems: 'center', backgroundColor: NAVY, borderRadius: 6, paddingVertical: 5, paddingHorizontal: 16 },
    logoRing: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#e3ac3a', padding: 2 },
    logo: { width: 34, height: 34, borderRadius: 17 },
    bannerRule: { width: 1, height: 34, backgroundColor: '#ffffff', opacity: 0.6, marginHorizontal: 14 },
    bannerText: { flex: 1, alignItems: 'center', marginRight: 58 },
    uni: { fontFamily: 'Source Serif 4', fontWeight: 600, fontSize: 17, color: '#ffffff' },
    uniSub: { fontSize: 9.5, fontStyle: 'italic', color: '#ffffff', marginTop: 2 },

    titleBand: { backgroundColor: SKY, borderRadius: 6, marginTop: 5, paddingVertical: 5, alignItems: 'center' },
    title: { fontSize: 15, fontWeight: 700, color: NAVY, letterSpacing: 0.3 },
    period: { fontSize: 10, fontWeight: 700, color: NAVY, marginTop: 3 },

    table: { marginTop: 6, borderWidth: 1, borderColor: RULE },
    thead: { flexDirection: 'row', backgroundColor: NAVY },
    th: { color: '#ffffff', fontWeight: 700, fontSize: 8.3, paddingVertical: 4, paddingHorizontal: 6, textAlign: 'center', borderRightWidth: 1, borderRightColor: NAVY_2 },
    sectionRow: { flexDirection: 'row', backgroundColor: SKY, borderTopWidth: 1, borderTopColor: RULE },
    sectionText: { fontSize: 9.3, fontWeight: 700, color: NAVY, paddingVertical: 2.6, paddingHorizontal: 8 },
    tr: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: RULE },
    td: { fontSize: 8.6, paddingVertical: 2.6, paddingHorizontal: 6, borderRightWidth: 1, borderRightColor: RULE },
    num: { textAlign: 'right' },
    center: { textAlign: 'center' },
    bold: { fontWeight: 700 },
    subRow: { flexDirection: 'row', backgroundColor: SKY_2, borderTopWidth: 1, borderTopColor: RULE },
    grandRow: { flexDirection: 'row', backgroundColor: NAVY, marginTop: 5, borderRadius: 4 },
    grandText: { color: '#ffffff', fontWeight: 700, fontSize: 10, paddingVertical: 4.5, paddingHorizontal: 6 },

    bottom: { flexDirection: 'row', marginTop: 8 },
    box: { flex: 1, borderWidth: 1, borderColor: RULE, borderRadius: 6, overflow: 'hidden' },
    boxHead: { backgroundColor: NAVY, paddingVertical: 3.5, paddingHorizontal: 10 },
    boxHeadText: { color: '#ffffff', fontWeight: 700, fontSize: 10 },
    sumRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: RULE },
    sumLabel: { flex: 1.4, fontWeight: 700, fontSize: 9, paddingVertical: 3.5, paddingHorizontal: 10, borderRightWidth: 1, borderRightColor: RULE },
    sumValue: { flex: 1, fontWeight: 700, fontSize: 9, paddingVertical: 3.5, paddingHorizontal: 8, textAlign: 'right' },
    sumPct: { width: 58, fontSize: 9, paddingVertical: 3.5, paddingHorizontal: 6, textAlign: 'right' },
    bullet: { flexDirection: 'row', paddingHorizontal: 10, paddingTop: 3 },
    bulletDot: { width: 10, fontSize: 9 },
    bulletText: { flex: 1, fontSize: 8.8, lineHeight: 1.3 },

    footer: { position: 'absolute', bottom: 12, left: 26, right: 26, flexDirection: 'row', justifyContent: 'space-between' },
    footerText: { fontSize: 7, color: '#94a3b8' },
});

const money = (n: number) => n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const naira = (n: number) => `₦${money(n)}`;

export default function ImprestHeadsPdf({ report, generatedBy, generatedAt }: { report: HeadsReport; generatedBy: string; generatedAt: Date }) {
    const { semesters, sections, grand, period, hasOther } = report;
    const SN = 34, HEAD = 0, SEM = semesters.length + (hasOther ? 1 : 0) > 3 ? 92 : 112, TOTAL = 108, PCT = 64;
    const w = (width: number) => (width ? { width } : { flex: 1 });
    const semCols = [
        ...semesters.map(sm => ({ key: sm.code, lines: [`Semester ${sm.code}`, `(${sm.span})`, '(₦)'] })),
        ...(hasOther ? [{ key: 'other', lines: ['Other dates', '(₦)'] }] : []),
    ];

    return (
        <Document title={`Individual Expenses Head Report, ${period.label}`} author="Cosmopolitan University Abuja" subject="Imprest: Individual Expenses Head Report" creator="CUA Internal Memo System">
            <Page size="A4" orientation="landscape" style={s.page}>
                <View style={s.footer} fixed>
                    <Text style={s.footerText}>{`Imprest retirement entries  ·  Prepared by ${generatedBy} on ${format(generatedAt, 'd MMM yyyy, HH:mm')}  ·  CUA Internal Memo System`}</Text>
                    <Text style={s.footerText} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
                </View>

                <View style={s.banner}>
                    <View style={s.logoRing}>
                        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
                        <Image src={LOGO_PATH} style={s.logo} />
                    </View>
                    <View style={s.bannerRule} />
                    <View style={s.bannerText}>
                        <Text style={s.uni}>Cosmopolitan University Abuja (CUA)</Text>
                        <Text style={s.uniSub}>A Private University (Limited by Guarantee)</Text>
                    </View>
                </View>

                <View style={s.titleBand}>
                    <Text style={s.title}>INDIVIDUAL EXPENSES HEAD REPORT</Text>
                    <Text style={s.period}>{`For the Period: ${period.label} (${period.semesterList})`}</Text>
                </View>

                <View style={s.table}>
                    <View style={s.thead}>
                        <Text style={[s.th, w(SN)]}>S/N</Text>
                        <Text style={[s.th, w(HEAD)]}>Expenses Head</Text>
                        {semCols.map(c => <Text key={c.key} style={[s.th, w(SEM)]}>{c.lines.join('\n')}</Text>)}
                        <Text style={[s.th, w(TOTAL)]}>{'Total\n(₦)'}</Text>
                        <Text style={[s.th, w(PCT), { borderRightWidth: 0 }]}>% of Total</Text>
                    </View>
                    {sections.map(sec => (
                        <View key={sec.key} wrap={false}>
                            <View style={s.sectionRow}><Text style={s.sectionText}>{`${sec.key}.  ${sec.title}`}</Text></View>
                            {sec.rows.map(r => (
                                <View key={r.sn} style={s.tr}>
                                    <Text style={[s.td, w(SN), s.center]}>{r.sn}</Text>
                                    <Text style={[s.td, w(HEAD)]}>{r.head}</Text>
                                    {r.bySemester.map((v, i) => <Text key={i} style={[s.td, w(SEM), s.num]}>{money(v)}</Text>)}
                                    <Text style={[s.td, w(TOTAL), s.num, s.bold]}>{money(r.total)}</Text>
                                    <Text style={[s.td, w(PCT), s.num, { borderRightWidth: 0 }]}>{`${r.percent.toFixed(1)}%`}</Text>
                                </View>
                            ))}
                            <View style={s.subRow}>
                                <Text style={[s.td, w(SN)]} />
                                <Text style={[s.td, w(HEAD), s.bold]}>{`Total ${sec.title} (${sec.key})`}</Text>
                                {sec.bySemester.map((v, i) => <Text key={i} style={[s.td, w(SEM), s.num, s.bold]}>{money(v)}</Text>)}
                                <Text style={[s.td, w(TOTAL), s.num, s.bold]}>{money(sec.total)}</Text>
                                <Text style={[s.td, w(PCT), s.num, s.bold, { borderRightWidth: 0 }]}>{`${sec.percent.toFixed(1)}%`}</Text>
                            </View>
                        </View>
                    ))}
                </View>

                <View style={s.grandRow} wrap={false}>
                    <Text style={[s.grandText, w(SN)]} />
                    <Text style={[s.grandText, w(HEAD), { textAlign: 'center' }]}>{`Grand Total (${sections.map(x => x.key).join(' + ')})`}</Text>
                    {grand.bySemester.map((v, i) => <Text key={i} style={[s.grandText, w(SEM), s.num]}>{money(v)}</Text>)}
                    <Text style={[s.grandText, w(TOTAL), s.num]}>{money(grand.total)}</Text>
                    <Text style={[s.grandText, w(PCT), s.num]}>{grand.total > 0 ? '100.0%' : '0.0%'}</Text>
                </View>

                <View style={s.bottom} wrap={false}>
                    <View style={[s.box, { marginRight: 10 }]}>
                        <View style={s.boxHead}><Text style={s.boxHeadText}>Report Summary</Text></View>
                        {sections.map(sec => (
                            <View key={sec.key} style={s.sumRow}>
                                <Text style={s.sumLabel}>{`Total ${sec.title}`}</Text>
                                <Text style={s.sumValue}>{naira(sec.total)}</Text>
                                <Text style={s.sumPct}>{`(${sec.percent.toFixed(1)}%)`}</Text>
                            </View>
                        ))}
                        <View style={[s.sumRow, { backgroundColor: SKY }]}>
                            <Text style={[s.sumLabel, { fontSize: 10 }]}>Grand Total Expenses</Text>
                            <Text style={[s.sumValue, { fontSize: 10 }]}>{naira(grand.total)}</Text>
                            <Text style={s.sumPct}>{grand.total > 0 ? '(100.0%)' : '(0.0%)'}</Text>
                        </View>
                    </View>
                    <View style={s.box}>
                        <View style={s.boxHead}><Text style={s.boxHeadText}>Key Observations</Text></View>
                        <View style={{ paddingBottom: 6 }}>
                            {report.observations.map((o, i) => (
                                <View key={i} style={s.bullet}>
                                    <Text style={s.bulletDot}>•</Text>
                                    <Text style={s.bulletText}>{o}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
