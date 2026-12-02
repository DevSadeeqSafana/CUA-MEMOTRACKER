import { query } from '@/lib/db';
import { getFinanceReport, type FinanceReportFilters } from '@/lib/finance-report';

// Consolidated vendor report: one row per vendor, adding up every memo in the finance
// queue raised for that vendor (Finance's chosen vendor, else the vendor on the memo).
// Uses the same figures as the Finance Report, so the two always agree:
// - Invoice amount: the total the Accountant set, else the memo's budget items total
// - Rejected memos are left out
// - A memo marked Processed counts as settled (balance 0)

export interface VendorReportMemo {
    processingId: number;
    uuid: string;
    reference: string | null;
    title: string;
    payee: string | null;
    status: string;
    routedAt: string;
    invoice: number;
    paid: number;
    balance: number;
}

export interface VendorReportRow {
    vendorId: number | null; // null: payees typed in by hand, not on the vendor list
    name: string;
    invoice: number;
    paid: number;
    balance: number;
    memos: VendorReportMemo[];
}

export interface VendorReport {
    rows: VendorReportRow[];
    totals: { invoice: number; paid: number; balance: number; memos: number };
}

const kobo = (v: number) => Math.round(v * 100);

export async function getVendorReport(filters: Pick<FinanceReportFilters, 'from' | 'to' | 'vendorId'>): Promise<VendorReport> {
    const report = await getFinanceReport(filters);
    const names = new Map(report.byVendor.map(v => [v.vendorId, v.label]));

    type Acc = VendorReportRow & { invoiceK: number; paidK: number; balanceK: number };
    const map = new Map<string, Acc>();
    for (const o of report.obligations) {
        if (o.status === 'Rejected') continue;
        const key = o.vendorId ? `v${o.vendorId}` : 'none';
        const acc = map.get(key) ?? {
            vendorId: o.vendorId,
            name: (o.vendorId && names.get(o.vendorId)) || (o.vendorId ? `Vendor #${o.vendorId}` : 'Payees not on the vendor list'),
            invoice: 0, paid: 0, balance: 0, memos: [], invoiceK: 0, paidK: 0, balanceK: 0,
        };
        acc.invoiceK += kobo(o.expected);
        acc.paidK += kobo(o.paid);
        acc.balanceK += kobo(o.balance);
        acc.memos.push({
            processingId: o.processingId, uuid: o.uuid, reference: o.reference, title: o.title, payee: o.payee,
            status: o.status, routedAt: o.routedAt, invoice: o.expected, paid: o.paid, balance: o.balance,
        });
        map.set(key, acc);
    }

    let invoiceK = 0, paidK = 0, balanceK = 0, memos = 0;
    const rows = Array.from(map.values())
        .map(({ invoiceK: i, paidK: p, balanceK: b, ...row }) => {
            invoiceK += i; paidK += p; balanceK += b; memos += row.memos.length;
            row.memos.sort((a, b2) => a.routedAt.localeCompare(b2.routedAt));
            return { ...row, invoice: i / 100, paid: p / 100, balance: b / 100 };
        })
        // Registered vendors by name; hand-typed payees last
        .sort((a, b) => (a.vendorId === null ? 1 : 0) - (b.vendorId === null ? 1 : 0) || a.name.localeCompare(b.name));

    return { rows, totals: { invoice: invoiceK / 100, paid: paidK / 100, balance: balanceK / 100, memos } };
}

/** Vendors that have at least one memo in the finance queue (for the "one vendor" picker). */
export async function listVendorsInFinanceQueue(): Promise<{ id: number; name: string }[]> {
    const rows = await query(`
        SELECT DISTINCT v.vendor_id, v.vendor_name
        FROM memo_finance_processing fp
        JOIN memos m ON m.id = fp.memo_id
        JOIN inventory_vendor v ON v.vendor_id = COALESCE(fp.vendor_id, m.vendor_id)
        ORDER BY v.vendor_name ASC
    `) as { vendor_id: number; vendor_name: string | null }[];
    return rows.map(r => ({ id: Number(r.vendor_id), name: r.vendor_name || `Vendor #${r.vendor_id}` }));
}
