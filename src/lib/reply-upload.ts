'use client';

import { uploadMemoReplyFiles } from '@/lib/actions';
import { directUploadEnabled, uploadFilesDirect, UploadError, type UploadedFile } from '@/lib/client-upload';

/**
 * Stores files picked for a memo reply and returns their metadata for postMemoReply:
 * straight to the upload server when direct upload is configured, otherwise through
 * the uploadMemoReplyFiles server action.
 */
export async function uploadReplyFiles(
    memoId: number,
    files: File[],
    onProgress?: (done: number, total: number) => void,
): Promise<UploadedFile[]> {
    if (files.length === 0) return [];
    if (directUploadEnabled()) return uploadFilesDirect(files, onProgress);
    const data = new FormData();
    files.forEach(f => data.append('files', f));
    const res = await uploadMemoReplyFiles(memoId, data);
    if (!res.success) throw new UploadError(res.error || "We couldn't upload the files. Please try again.");
    onProgress?.(files.length, files.length);
    return res.files;
}
