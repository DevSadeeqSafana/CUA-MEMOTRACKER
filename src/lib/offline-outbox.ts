'use client';

import type { PostMemoReplyInput } from '@/lib/actions';

/**
 * Replies written without a connection, kept in IndexedDB (files included) until they can
 * be sent. Sent by <OutboxSync /> when the device is back online; cleared on sign-out.
 */
export interface QueuedReply {
    id: string;
    memoId: number;
    memoTitle: string;
    /** postMemoReply input without new attachments: those are uploaded when sending */
    input: Omit<PostMemoReplyInput, 'attachments'>;
    files: File[];
    createdAt: string;
}

const DB_NAME = 'imts-offline';
const STORE = 'reply-outbox';
export const OUTBOX_CHANGED_EVENT = 'imts:outbox-changed';

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await openDb();
    try {
        return await new Promise<T>((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const req = fn(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(req.result as T);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

const changed = () => window.dispatchEvent(new Event(OUTBOX_CHANGED_EVENT));

export async function queueReply(item: Omit<QueuedReply, 'id' | 'createdAt'>) {
    const entry: QueuedReply = { ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    await run('readwrite', s => s.put(entry));
    changed();
    return entry;
}

export async function listQueuedReplies(): Promise<QueuedReply[]> {
    if (typeof indexedDB === 'undefined') return [];
    const all = await run<QueuedReply[]>('readonly', s => s.getAll());
    return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeQueuedReply(id: string) {
    await run('readwrite', s => s.delete(id));
    changed();
}

export async function clearOutbox() {
    if (typeof indexedDB === 'undefined') return;
    await run('readwrite', s => s.clear());
    changed();
}
