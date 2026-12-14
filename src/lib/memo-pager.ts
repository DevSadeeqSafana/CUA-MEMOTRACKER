'use client';

// Previous / Next on an opened memo: follows the list the user opened it from, exactly as it
// was shown (folder, tab, search and stars are applied in the browser, so the order only
// exists there). The list is kept in sessionStorage, per browser tab.

const KEY = 'cua.memoList';

export interface MemoList {
    listUrl: string;    // where "Back" returns to, e.g. /dashboard/tasks?folder=actions
    listLabel: string;  // e.g. "Action Queue"
    hrefs: string[];    // memo links in display order
}

export function saveMemoList(list: MemoList) {
    try {
        // A memo can appear twice in a folder (e.g. two approval steps); keep the first
        const hrefs = Array.from(new Set(list.hrefs));
        sessionStorage.setItem(KEY, JSON.stringify({ ...list, hrefs }));
    } catch { /* storage unavailable: the memo page falls back to Back to Inbox */ }
}

/** The stored list as text (a stable snapshot for useSyncExternalStore). */
export function readMemoListRaw(): string | null {
    try { return sessionStorage.getItem(KEY); } catch { return null; }
}

export function parseMemoList(raw: string | null): MemoList | null {
    try {
        if (!raw) return null;
        const v = JSON.parse(raw);
        if (!v || typeof v.listUrl !== 'string' || !Array.isArray(v.hrefs)) return null;
        // Only accept in-app links
        if (!v.listUrl.startsWith('/dashboard')) return null;
        return {
            listUrl: v.listUrl,
            listLabel: typeof v.listLabel === 'string' && v.listLabel ? v.listLabel : 'Inbox',
            hrefs: v.hrefs.filter((h: unknown): h is string => typeof h === 'string' && h.startsWith('/dashboard/memos/')),
        };
    } catch {
        return null;
    }
}
