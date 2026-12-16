import type { Metadata } from 'next';
import Image from 'next/image';
import ReloadButton from './ReloadButton';

export const metadata: Metadata = { title: 'Offline – IMTS' };
export const dynamic = 'force-static';

// Shown by the service worker when there is no connection and the page asked for was
// never opened on this device (so there is no saved copy of it).
export default function OfflinePage() {
    return (
        <main className="flex min-h-screen items-center justify-center bg-[#f4f7fb] p-6">
            <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                <Image src="/CUALogo.png" alt="" width={64} height={62} className="mx-auto" />
                <h1 className="mt-5 text-lg font-black text-[#0b2a5b]">You&apos;re offline</h1>
                <p className="mt-2 text-sm text-slate-600">
                    This page hasn&apos;t been saved on this device yet. Memos you opened recently are still
                    available to read. Go back, or try again when you have a connection.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                    Replies you write while offline are kept on this device and sent when you reconnect.
                </p>
                <ReloadButton />
            </div>
        </main>
    );
}
