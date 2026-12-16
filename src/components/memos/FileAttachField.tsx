'use client';

import { useRef } from 'react';
import { Paperclip, FileText, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { formatBytes, MAX_ATTACHMENT_BYTES } from '@/lib/client-upload';
import DocumentPreviewModal from '@/components/memos/DocumentPreviewModal';

export const MAX_MESSAGE_FILES = 10;

export interface MessageAttachment {
    id: number;
    url: string;
    name: string;
    size: number;
    type: string;
}

export function AttachmentChip({ name, size, note, disabled, onRemove }: { name: string; size: number; note?: string; disabled?: boolean; onRemove: () => void }) {
    return (
        <li className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1 pl-2 pr-1 text-[11px] font-bold text-slate-700">
            <FileText size={12} className="shrink-0 text-slate-400" />
            <span className="truncate" title={name}>{name}</span>
            <span className="shrink-0 font-medium text-slate-400">{size > 0 ? formatBytes(size) : ''}{note ? ` · ${note}` : ''}</span>
            <button type="button" aria-label={`Remove ${name}`} onClick={onRemove} disabled={disabled}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50">
                <X size={11} />
            </button>
        </li>
    );
}

/**
 * "Attach files" button with the picked files as removable chips. The parent keeps the
 * File list and uploads it on send (see uploadReplyFiles). `extraCount` counts files
 * already attached another way (e.g. passed on when forwarding), shown via `children`.
 */
export default function FileAttachField({
    files,
    onChange,
    disabled,
    progress,
    extraCount = 0,
    children,
}: {
    files: File[];
    onChange: (files: File[]) => void;
    disabled?: boolean;
    progress?: { done: number; total: number } | null;
    extraCount?: number;
    children?: React.ReactNode;
}) {
    const input = useRef<HTMLInputElement>(null);
    const total = files.length + extraCount;

    const add = (picked: FileList | null) => {
        if (!picked) return;
        const list = Array.from(picked);
        const big = list.find(f => f.size > MAX_ATTACHMENT_BYTES);
        if (big) { toast.error(`"${big.name}" is ${formatBytes(big.size)}; attachments must be under ${formatBytes(MAX_ATTACHMENT_BYTES)}.`); return; }
        if (total + list.length > MAX_MESSAGE_FILES) { toast.error(`A message can carry at most ${MAX_MESSAGE_FILES} files.`); return; }
        onChange([...files, ...list]);
    };

    return (
        <div>
            <input ref={input} type="file" multiple className="hidden" onChange={e => { add(e.target.files); e.target.value = ''; }} />
            <button
                type="button"
                onClick={() => input.current?.click()}
                disabled={disabled || total >= MAX_MESSAGE_FILES}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-[#0b2a5b] transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
                <Paperclip size={12} /> Attach files
            </button>
            {(files.length > 0 || children) && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                    {children}
                    {files.map((f, i) => (
                        <AttachmentChip key={`${f.name}-${i}`} name={f.name} size={f.size} disabled={disabled}
                            onRemove={() => onChange(files.filter((_, j) => j !== i))} />
                    ))}
                </ul>
            )}
            {progress && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                    <Loader2 size={11} className="animate-spin" /> Uploading {Math.min(progress.done + 1, progress.total)} of {progress.total}…
                </p>
            )}
        </div>
    );
}

/** Files attached to a sent message, each opening in the document preview. */
export function MessageAttachments({ files }: { files: MessageAttachment[] }) {
    if (!files?.length) return null;
    return (
        <div className="mt-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400">
                <Paperclip size={11} /> {files.length} attachment{files.length === 1 ? '' : 's'}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {files.map(f => (
                    <DocumentPreviewModal key={f.id} fileUrl={f.url} fileName={f.name} fileType={f.type} fileSize={f.size} />
                ))}
            </div>
        </div>
    );
}
