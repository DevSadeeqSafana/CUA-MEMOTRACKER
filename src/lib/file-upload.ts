import { writeFile, mkdir } from 'fs/promises';
import path from 'path';

// Server-side file storage, shared by memo attachments and imprest evidence.
// Sends the file to the backend upload endpoint when it is configured, and falls back to
// public/uploads on this server. Returns the stored file's URL/path.
// (Not a server action: imported by server actions, never by client code.)

export async function storeUploadedFile(file: File, prefix: string): Promise<string> {
    const uploadDir = path.join(process.cwd(), 'public', 'uploads');
    const uploadApiUrl = process.env.UPLOAD_API_URL || process.env.NEXT_PUBLIC_UPLOAD_API_URL;
    const uploadSecretToken = process.env.UPLOAD_SECRET_TOKEN || process.env.MEMO_UPLOAD_SECRET;

    try { await mkdir(uploadDir, { recursive: true }); } catch { /* exists or read-only */ }

    let filePath = '';

    // Try remote upload
    if (uploadApiUrl && uploadSecretToken) {
        try {
            const formData = new FormData();
            formData.append('file', file);

            const response = await fetch(uploadApiUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${uploadSecretToken}`
                },
                body: formData
            });

            if (response.ok) {
                const result = await response.json();
                if (result.success && result.file && result.file.url) {
                    filePath = result.file.url;
                }
            } else {
                console.error(`Upload failed for ${file.name}: HTTP ${response.status}`);
            }
        } catch (e) {
            console.error('External upload error:', e);
        }
    }

    // Fallback to local
    if (!filePath) filePath = await storeFileLocally(file, prefix);

    return filePath;
}

/** Saves a file under public/uploads on this server and returns its /uploads/… URL. */
export async function storeFileLocally(file: File, prefix: string): Promise<string> {
    const uploadDir = path.join(process.cwd(), 'public', 'uploads');
    try { await mkdir(uploadDir, { recursive: true }); } catch { /* exists or read-only */ }
    // Keep only safe characters so a crafted name cannot leave the uploads folder
    const safeName = path.basename(file.name).replace(/[^\w.\-]+/g, '_') || 'file';
    const fileName = `${prefix}-${Date.now()}-${safeName}`;
    await writeFile(path.join(uploadDir, fileName), Buffer.from(await file.arrayBuffer()));
    return `/uploads/${fileName}`;
}
