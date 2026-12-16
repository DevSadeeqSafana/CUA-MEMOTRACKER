import { readFile } from 'fs/promises';
import path from 'path';

// Serves the service worker at /sw.js (root scope), stamped with this build's id so each
// deploy produces a new worker and installed apps are offered the update.
// Generated once at build time; the file itself is src/pwa/service-worker.js.
export const dynamic = 'force-static';

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || 'dev';

export async function GET() {
    const source = await readFile(path.join(process.cwd(), 'src', 'pwa', 'service-worker.js'), 'utf8');
    return new Response(source.replaceAll('__BUILD_ID__', BUILD_ID), {
        headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            // Browsers must always check for a newer worker
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Service-Worker-Allowed': '/',
        },
    });
}
