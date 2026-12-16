'use client';

export default function ReloadButton() {
    return (
        <div className="mt-6 flex justify-center gap-3">
            <button
                type="button"
                onClick={() => history.back()}
                className="rounded-xl bg-slate-200 px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-300"
            >
                Go back
            </button>
            <button
                type="button"
                onClick={() => location.reload()}
                className="rounded-xl bg-[#0b2a5b] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1a5aa6]"
            >
                Try again
            </button>
        </div>
    );
}
