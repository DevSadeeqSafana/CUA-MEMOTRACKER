'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { WifiOff, Clock } from 'lucide-react';
import { postMemoReply } from '@/lib/actions';
import { listQueuedReplies, removeQueuedReply, OUTBOX_CHANGED_EVENT } from '@/lib/offline-outbox';
import { uploadReplyFiles } from '@/lib/reply-upload';

function useOnline() {
    const [online, setOnline] = useState(true);
    useEffect(() => {
        const update = () => setOnline(navigator.onLine);
        update();
        window.addEventListener('online', update);
        window.addEventListener('offline', update);
        return () => {
            window.removeEventListener('online', update);
            window.removeEventListener('offline', update);
        };
    }, []);
    return online;
}

/** Sends the queued replies one by one. Returns how many went out. */
async function flushOutbox(): Promise<number> {
    let sent = 0;
    for (const item of await listQueuedReplies()) {
        if (!navigator.onLine) break;
        try {
            const attachments = await uploadReplyFiles(item.memoId, item.files);
            const res = await postMemoReply(item.memoId, { ...item.input, attachments });
            if (res.success) {
                sent++;
                await removeQueuedReply(item.id);
            } else {
                // The server refused it (e.g. a recipient was deactivated): retrying will not help
                await removeQueuedReply(item.id);
                toast.error(`Your saved reply on "${item.memoTitle}" could not be sent: ${res.error || 'please write it again.'}`, { duration: 10000 });
            }
        } catch (e) {
            // Connection dropped again: keep it for the next attempt
            console.error('Sending a queued reply failed:', e);
            break;
        }
    }
    return sent;
}

/**
 * Offline banner for the dashboard, plus the sender for replies written offline:
 * on reconnect (and when the app opens) queued replies are sent automatically.
 */
export default function OfflineStatus() {
    const online = useOnline();
    const router = useRouter();
    const [queued, setQueued] = useState(0);
    const flushing = useRef(false);

    const refreshCount = useCallback(() => {
        listQueuedReplies().then(list => setQueued(list.length)).catch(() => setQueued(0));
    }, []);

    useEffect(() => {
        refreshCount();
        window.addEventListener(OUTBOX_CHANGED_EVENT, refreshCount);
        return () => window.removeEventListener(OUTBOX_CHANGED_EVENT, refreshCount);
    }, [refreshCount]);

    useEffect(() => {
        if (!online || queued === 0 || flushing.current) return;
        flushing.current = true;
        const run = async () => {
            const sent = await flushOutbox();
            if (sent > 0) {
                toast.success(`${sent} saved ${sent === 1 ? 'reply was' : 'replies were'} sent.`);
                router.refresh();
            }
        };
        // One tab at a time, so a reply open in two tabs is never sent twice
        const locked = navigator.locks
            ? navigator.locks.request('imts-reply-outbox', { ifAvailable: true }, lock => (lock ? run() : undefined))
            : run();
        Promise.resolve(locked).finally(() => { flushing.current = false; });
    }, [online, queued, router]);

    if (online && queued === 0) return null;

    return (
        <div
            role="status"
            className={online
                ? 'flex items-center justify-center gap-2 bg-blue-50 px-4 py-1.5 text-[11px] font-bold text-blue-800'
                : 'flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-[11px] font-bold text-amber-900'}
        >
            {online ? <Clock size={12} /> : <WifiOff size={12} />}
            {online
                ? `Sending ${queued} saved ${queued === 1 ? 'reply' : 'replies'}…`
                : `You're offline. Showing saved copies; approvals and edits need a connection.${queued > 0 ? ` ${queued} ${queued === 1 ? 'reply' : 'replies'} waiting to send.` : ''}`}
        </div>
    );
}
