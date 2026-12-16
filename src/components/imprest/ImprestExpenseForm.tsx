'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ImageIcon, Paperclip, Receipt, Save, Send, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IMPREST_EXPENSE_SECTIONS } from '@/lib/imprest-categories';
import { addImprestExpense, updateImprestExpense } from '@/lib/imprest-actions';
import { directUploadEnabled, formatBytes, MAX_ATTACHMENT_BYTES, uploadFilesDirect, UploadError } from '@/lib/client-upload';
import type { ImprestExpense, ImprestExpenseFile, ImprestFileKind } from '@/lib/imprest';

const formatNGN = (v: number) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayLagos = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
const input = 'w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 outline-none';
const label = 'block text-[9px] font-black uppercase tracking-widest text-slate-500';

const SLOTS: { kind: ImprestFileKind; title: string; hint: string; accept: string; icon: typeof Receipt; required?: boolean }[] = [
    { kind: 'Proof of payment', title: 'Proof of payment', hint: 'Receipt, invoice or transfer slip', accept: 'image/*,application/pdf', icon: Receipt, required: true },
    { kind: 'Item photo', title: 'Pictures of the items', hint: 'Photos of what was bought or repaired', accept: 'image/*', icon: ImageIcon },
    { kind: 'Other evidence', title: 'Other evidence', hint: 'Delivery note, quotation, signed list…', accept: 'image/*,application/pdf,.doc,.docx,.xls,.xlsx', icon: Paperclip },
];

type Picked = { key: string; kind: ImprestFileKind; file: File; preview: string | null };

/**
 * Records a new imprest expense, or corrects one (Pending or Rejected) when `editing` is given.
 * `available` is the balance the entry may use: the balance in hand, plus the entry's own
 * amount when editing.
 */
export default function ImprestExpenseForm({
    imprestId,
    available,
    editing,
    onDone,
}: {
    imprestId: number;
    available: number;
    editing?: ImprestExpense;
    onDone?: () => void;
}) {
    const router = useRouter();
    const [date, setDate] = useState(editing?.date ?? todayLagos());
    const [category, setCategory] = useState(editing?.category ?? '');
    const [description, setDescription] = useState(editing?.description ?? '');
    const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
    const [receiptRef, setReceiptRef] = useState(editing?.receiptRef ?? '');
    const [picked, setPicked] = useState<Picked[]>([]);
    const [removedIds, setRemovedIds] = useState<number[]>([]);
    const [saving, setSaving] = useState(false);
    const [progress, setProgress] = useState<string | null>(null);
    const previews = useRef<string[]>([]);

    useEffect(() => () => previews.current.forEach(u => URL.revokeObjectURL(u)), []);

    const kept: ImprestExpenseFile[] = useMemo(
        () => (editing?.files ?? []).filter(f => !removedIds.includes(f.id)),
        [editing, removedIds]
    );
    const amountNum = Number(amount.replace(/,/g, ''));
    const over = Number.isFinite(amountNum) && Math.round(amountNum * 100) > Math.round(available * 100);
    const hasProof = kept.some(f => f.kind === 'Proof of payment') || picked.some(p => p.kind === 'Proof of payment');

    const addFiles = (kind: ImprestFileKind, list: FileList | null) => {
        if (!list) return;
        const next: Picked[] = [];
        for (const file of Array.from(list)) {
            if (file.size > MAX_ATTACHMENT_BYTES) { toast.error(`"${file.name}" is ${formatBytes(file.size)}. Each file must be under ${formatBytes(MAX_ATTACHMENT_BYTES)}.`); continue; }
            if (kind === 'Item photo' && !file.type.startsWith('image/')) { toast.error(`"${file.name}" is not a picture.`); continue; }
            const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
            if (preview) previews.current.push(preview);
            next.push({ key: `${kind}-${file.name}-${file.size}-${Math.random()}`, kind, file, preview });
        }
        setPicked(p => [...p, ...next]);
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!category) { toast.error('Choose the expense head.'); return; }
        if (description.trim().length < 10) { toast.error('Describe the purchase: what was bought, how many, and who supplied it.'); return; }
        if (!Number.isFinite(amountNum) || amountNum <= 0) { toast.error('Enter the amount spent as a number greater than zero.'); return; }
        if (over) { toast.error(`This is more than the balance in hand (${formatNGN(available)}).`); return; }
        if (!hasProof) { toast.error('Attach the proof of payment (receipt, invoice or transfer slip).'); return; }

        setSaving(true);
        try {
            const fd = new FormData();
            fd.set('date', date);
            fd.set('category', category);
            fd.set('description', description);
            fd.set('amount', amount);
            fd.set('receiptRef', receiptRef);
            if (removedIds.length) fd.set('remove_file_ids', JSON.stringify(removedIds));

            if (picked.length) {
                if (directUploadEnabled()) {
                    setProgress(`Uploading 0 of ${picked.length}…`);
                    const uploaded = await uploadFilesDirect(picked.map(p => p.file), (done, total) => setProgress(`Uploading ${done} of ${total}…`));
                    fd.set('uploaded_files', JSON.stringify(uploaded.map((u, i) => ({ ...u, kind: picked[i].kind }))));
                } else {
                    picked.forEach(p => fd.append(`file:${p.kind}`, p.file));
                }
            }
            setProgress('Saving…');

            const res = editing ? await updateImprestExpense(editing.id, fd) : await addImprestExpense(imprestId, fd);
            if (!res.success) { toast.error(res.error); return; }

            toast.success(editing
                ? 'Entry updated and sent to the Accountant for review.'
                : `Expense sent to the Accountant for review. Balance in hand: ${formatNGN(res.balance)}`);
            if (!editing) {
                setCategory(''); setDescription(''); setAmount(''); setReceiptRef('');
            }
            setPicked([]);
            setRemovedIds([]);
            onDone?.();
            router.refresh();
        } catch (err) {
            toast.error(err instanceof UploadError ? err.message : "We couldn't save this expense. Please try again.");
        } finally {
            setSaving(false);
            setProgress(null);
        }
    };

    return (
        <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
            {editing?.status === 'Rejected' && editing.reviewNote && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                    <p className="text-[9px] font-black uppercase tracking-widest text-rose-600">Why it was rejected</p>
                    <p className="text-xs font-medium text-rose-900 mt-0.5 whitespace-pre-line">{editing.reviewNote}</p>
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1">
                    <span className={label}>Date spent</span>
                    <input type="date" required value={date} max={todayLagos()} onChange={e => setDate(e.target.value)} className={input} />
                </label>
                <label className="space-y-1 lg:col-span-2">
                    <span className={label}>Expense head</span>
                    <select required value={category} onChange={e => setCategory(e.target.value)} className={input}>
                        <option value="">Choose…</option>
                        {IMPREST_EXPENSE_SECTIONS.map(sec => (
                            <optgroup key={sec.key} label={`${sec.key}. ${sec.title}`}>
                                {sec.heads.map(h => <option key={h} value={h}>{h}</option>)}
                            </optgroup>
                        ))}
                    </select>
                </label>
                <label className="space-y-1">
                    <span className={label}>Amount (₦)</span>
                    <input inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 4500" className={cn(input, over && 'border-rose-400')} />
                </label>
                <label className="space-y-1 sm:col-span-2 lg:col-span-3">
                    <span className={label}>Description of the purchase</span>
                    <textarea
                        required
                        rows={3}
                        value={description}
                        maxLength={2000}
                        onChange={e => setDescription(e.target.value)}
                        placeholder="What was bought or paid for, how many, the unit price, who supplied it and where it was used. e.g. 4 bags of detergent at ₦1,125 each from Kano Mart, for cleaning Block B."
                        className={cn(input, 'resize-y')}
                    />
                </label>
                <label className="space-y-1">
                    <span className={label}>Receipt no. (optional)</span>
                    <input value={receiptRef} maxLength={100} onChange={e => setReceiptRef(e.target.value)} className={input} />
                </label>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {SLOTS.map(slot => {
                    const Icon = slot.icon;
                    const keptHere = kept.filter(f => f.kind === slot.kind);
                    const pickedHere = picked.filter(p => p.kind === slot.kind);
                    const missing = slot.required && keptHere.length + pickedHere.length === 0;
                    return (
                        <div key={slot.kind} className={cn('rounded-lg border bg-white p-3', missing ? 'border-amber-300' : 'border-slate-200')}>
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-[#0b2a5b]">
                                        <Icon size={12} /> {slot.title}{slot.required && <span className="text-rose-500">*</span>}
                                    </p>
                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">{slot.hint}</p>
                                </div>
                                <label className="shrink-0 cursor-pointer px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[9px] font-black uppercase tracking-widest text-slate-600">
                                    Add
                                    <input
                                        type="file"
                                        multiple
                                        accept={slot.accept}
                                        {...(slot.kind === 'Item photo' ? { capture: 'environment' as const } : {})}
                                        className="sr-only"
                                        onChange={e => { addFiles(slot.kind, e.target.files); e.target.value = ''; }}
                                    />
                                </label>
                            </div>
                            {(keptHere.length > 0 || pickedHere.length > 0) && (
                                <ul className="mt-2 space-y-1.5">
                                    {keptHere.map(f => (
                                        <li key={`k${f.id}`} className="flex items-center gap-2">
                                            {f.type.startsWith('image/')
                                                // eslint-disable-next-line @next/next/no-img-element
                                                ? <img src={f.url} alt="" className="w-8 h-8 rounded object-cover border border-slate-200" />
                                                : <Paperclip size={13} className="text-slate-400" />}
                                            <a href={f.url} target="_blank" rel="noreferrer" className="flex-1 min-w-0 truncate text-[11px] font-bold text-slate-700 hover:underline">{f.name}</a>
                                            <button type="button" onClick={() => setRemovedIds(ids => [...ids, f.id])} aria-label={`Remove ${f.name}`} className="p-1 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50"><X size={12} /></button>
                                        </li>
                                    ))}
                                    {pickedHere.map(p => (
                                        <li key={p.key} className="flex items-center gap-2">
                                            {p.preview
                                                // eslint-disable-next-line @next/next/no-img-element
                                                ? <img src={p.preview} alt="" className="w-8 h-8 rounded object-cover border border-slate-200" />
                                                : <Paperclip size={13} className="text-slate-400" />}
                                            <span className="flex-1 min-w-0 truncate text-[11px] font-bold text-slate-700">{p.file.name} <span className="font-medium text-slate-400">({formatBytes(p.file.size)})</span></span>
                                            <button type="button" onClick={() => setPicked(list => list.filter(x => x.key !== p.key))} aria-label={`Remove ${p.file.name}`} className="p-1 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50"><X size={12} /></button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    );
                })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className={cn('text-[10px] font-medium', over ? 'text-rose-600' : 'text-slate-400')}>
                    {over ? `More than the ${formatNGN(available)} you have in hand.` : `Available: ${formatNGN(available)}. The Accountant reviews each entry before it counts as spent.`}
                </p>
                <div className="flex items-center gap-2">
                    {onDone && editing && (
                        <button type="button" onClick={onDone} disabled={saving} className="px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-100">Cancel</button>
                    )}
                    <button type="submit" disabled={saving || over} className="flex items-center gap-2 px-4 py-2 bg-[#0b2a5b] hover:bg-[#1a5aa6] text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors disabled:opacity-50">
                        {editing ? <Save size={13} /> : <Send size={13} />}
                        {saving ? (progress ?? 'Saving…') : editing ? (editing.status === 'Rejected' ? 'Resubmit for review' : 'Save changes') : 'Submit for review'}
                    </button>
                </div>
            </div>
        </form>
    );
}
