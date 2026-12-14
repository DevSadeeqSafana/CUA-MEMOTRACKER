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
    if (!filePath) {
        const buffer = Buffer.from(await file.arrayBuffer());
        const fileName = `${prefix}-${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
        filePath = `/uploads/${fileName}`;
        await writeFile(path.join(uploadDir, fileName), buffer);
    }

    return filePath;
}
