import { NextResponse } from 'next/server';
import { storeFileLocally } from '@/lib/file-upload';
import { verifyUploadTicket } from '@/lib/upload-ticket';

// Same limit as MAX_ATTACHMENT_BYTES in client-upload.ts (a client module)
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

// Development stand-in for the backend upload endpoint
// (backend/server/routes/memo-tracker/uploads.js). When that server is not running
// locally, the browser falls back to this route (see src/lib/client-upload.ts).
// It takes the same request (multipart `file` + Bearer upload ticket), saves the file
// under public/uploads and answers in the same shape. Never served in production.

export async function POST(request: Request) {
    if (process.env.NODE_ENV === 'production') {
        return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }

    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
    if (!verifyUploadTicket(token)) {
        return NextResponse.json({ success: false, error: 'Invalid or expired upload ticket' }, { status: 401 });
    }

    let file: FormDataEntryValue | null;
    try {
        file = (await request.formData()).get('file');
    } catch {
        return NextResponse.json({ success: false, error: 'Expected a multipart form with a file' }, { status: 400 });
    }
    if (!file || typeof file === 'string' || file.size === 0) {
        return NextResponse.json({ success: false, error: 'No file received' }, { status: 400 });
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
        return NextResponse.json({ success: false, error: 'File too large' }, { status: 413 });
    }

    const url = await storeFileLocally(file, 'dev-upload');
    return NextResponse.json({
        success: true,
        file: { url, name: file.name, size: file.size, type: file.type || 'application/octet-stream' },
    });
}
