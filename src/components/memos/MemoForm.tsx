'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
    Save,
    Send,
    Paperclip,
    X,
    Plus,
    AlertCircle,
    Users as UsersIcon,
    Check,
    Wallet,
    Loader2,
    Trash2,
    ChevronDown,
    Building2,
    Pencil,
} from 'lucide-react';
import RichTextEditor from './RichTextEditor';
import { cn } from '@/lib/utils';
import { getBudgetItemsByListId, getBudgetYears, getBudgetItemLists, getDepartments, getCurrentFiscalYear } from '@/lib/actions';
import toast from 'react-hot-toast';
import VendorPicker from '@/components/vendors/VendorPicker';
import type { VendorOption } from '@/lib/vendor-data';

const budgetItemSchema = z.object({
    name: z.string(),
    budget_category: z.string().optional(),
    budget_item_group: z.string().optional(),
    specific_item: z.string().optional(),
    description: z.string().optional(),
    quantity: z.number().min(1, 'Quantity must be at least 1'),
    amount: z.number().min(0),
    total: z.number().optional(),
    // Who supplies / is paid for this item (shared Staff Portal vendor list)
    vendor: z.custom<VendorOption | null>().optional().nullable(),
    // A new invoice / quotation for this item
    file: z.any().optional(),
    // An invoice already saved on the item (edit mode)
    attachment_path: z.string().optional().nullable(),
});

const memoSchema = z.object({
    title: z.string().min(5, 'Title must be at least 5 characters'),
    department: z.string().min(1, 'Department is required'),
    category: z.string().min(1, 'Category is required'),
    priority: z.enum(['Low', 'Medium', 'High']),
    memo_type: z.enum(['Informational', 'Approval', 'Action']),
    expiry_date: z.string().optional(),
    content: z.string().min(20, 'Content is too short'),
    recipient_ids: z.array(z.number()).min(1, 'Please select at least one primary recipient'),
    cc_ids: z.array(z.number()).default([]),
    bcc_ids: z.array(z.number()).default([]),
    year_id: z.string().optional(),
    budget_category: z.string().optional(),
    other_category: z.string().optional(),
    custom_category: z.string().optional(),
    // A memo with requisition items is a budget memo; without them, a general memo.
    budget_items: z.array(budgetItemSchema).default([]),
}).superRefine((data, ctx) => {
    if (data.budget_items.length > 0) {
        if (!data.year_id) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Budget Year is required', path: ['year_id'] });
        }
        data.budget_items.forEach((item, idx) => {
            if (!item.budget_category || item.budget_category.trim().length === 0) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Requisition item ${idx + 1}: Budget category is required`, path: ['budget_items', idx, 'budget_category'] });
            }
            if (!item.name || item.name.trim().length === 0) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Requisition item ${idx + 1}: Budget item is required`, path: ['budget_items', idx, 'name'] });
            }
        });
    }
    if (data.category === 'Others' && (!data.custom_category || data.custom_category.trim().length === 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Please specify the classification', path: ['custom_category'] });
    }
});

type MemoFormValues = z.infer<typeof memoSchema>;
export type MemoFormSubmitData = MemoFormValues & {
    is_budget_memo: boolean;
    attachments: File[];
    removed_attachment_ids: number[];
};

interface ExistingAttachment {
    id: number;
    file_name: string;
    file_size?: number;
}

interface MemoFormProps {
    initialData?: Partial<MemoFormValues>;
    onSubmit: (data: MemoFormSubmitData, isDraft: boolean) => void;
    isLoading?: boolean;
    recipients?: any[];
    // Attachments already saved on the memo (edit mode); the user may remove them
    existingAttachments?: ExistingAttachment[];
    // Finance users can also enter bank details when registering a vendor
    canManageVendors?: boolean;
    // 'modal': fills the compose window; the body scrolls and the toolbar stays at the bottom
    variant?: 'page' | 'modal';
    // Told whenever the form gains or loses unsaved changes (used to confirm closing the compose window)
    onDirtyChange?: (dirty: boolean) => void;
}

const emptyItem = () => ({ budget_category: '', name: '', description: '', quantity: 1, amount: 0, total: 0, vendor: null, attachment_path: null });

const fileNameOf = (path?: string | null) => (path ? decodeURIComponent(path.split('/').pop() || path).replace(/^\d+-/, '') : '');

// Inline recipient search row (like Gmail's To/CC/BCC fields)
function RecipientRow({
    label,
    fieldKey,
    recipients,
    selectedIds,
    onToggle,
    color = 'blue',
    trailing,
}: {
    label: string;
    fieldKey: 'recipient_ids' | 'cc_ids' | 'bcc_ids';
    recipients: any[];
    selectedIds: number[];
    onToggle: (id: number, field: 'recipient_ids' | 'cc_ids' | 'bcc_ids') => void;
    color?: 'blue' | 'slate' | 'purple';
    trailing?: React.ReactNode;
}) {
    const [search, setSearch] = useState('');
    const [open, setOpen] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);

    const colorMap = {
        blue: { chip: 'bg-blue-50 border-blue-100 text-blue-700' },
        slate: { chip: 'bg-slate-100 border-slate-200 text-slate-600' },
        purple: { chip: 'bg-purple-50 border-purple-100 text-purple-700' },
    }[color];

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const filtered = recipients.filter(r =>
        !selectedIds.includes(r.id) &&
        (r.username.toLowerCase().includes(search.toLowerCase()) || r.department.toLowerCase().includes(search.toLowerCase()))
    );

    return (
        <div ref={wrapperRef} className="flex items-start gap-3 py-2 border-b border-slate-100">
            <span className="text-sm text-slate-500 mt-1 shrink-0 w-14">{label}</span>

            <div className="flex flex-wrap items-center gap-1.5 flex-1 relative min-w-0">
                {selectedIds.map(id => {
                    const user = recipients.find(r => r.id === id);
                    return user ? (
                        <span key={id} className={cn('flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold', colorMap.chip)}>
                            {user.username}
                            <button type="button" onClick={() => onToggle(id, fieldKey)} className="ml-1 opacity-60 hover:opacity-100 transition-opacity" aria-label={`Remove ${user.username}`}>
                                <X size={11} />
                            </button>
                        </span>
                    ) : null;
                })}
                <input
                    type="text"
                    value={search}
                    onChange={e => { setSearch(e.target.value); setOpen(true); }}
                    onFocus={() => setOpen(true)}
                    className="flex-1 min-w-[140px] bg-transparent outline-none text-sm text-slate-700 py-1"
                    aria-label={`${label} recipients`}
                />

                {open && search.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 max-h-[220px] overflow-y-auto py-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                        {filtered.length === 0 ? (
                            <p className="px-4 py-3 text-[11px] text-slate-400 font-bold uppercase tracking-widest text-center">No matches</p>
                        ) : (
                            filtered.map(user => (
                                <button
                                    key={user.id}
                                    type="button"
                                    onClick={() => { onToggle(user.id, fieldKey); setSearch(''); setOpen(false); }}
                                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 text-left transition-colors group/opt"
                                >
                                    <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center font-black text-[10px] group-hover/opt:bg-blue-100 group-hover/opt:text-blue-600 transition-colors shrink-0">
                                        {user.username[0]}
                                    </div>
                                    <div className="overflow-hidden">
                                        <p className="text-xs font-bold text-slate-700 truncate">{user.username}</p>
                                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest truncate">{user.department}</p>
                                    </div>
                                    <Plus size={13} className="ml-auto text-slate-300 group-hover/opt:text-blue-500 shrink-0" />
                                </button>
                            ))
                        )}
                    </div>
                )}
            </div>
            {trailing}
        </div>
    );
}

export default function MemoForm({
    initialData,
    onSubmit,
    isLoading,
    recipients = [],
    existingAttachments = [],
    canManageVendors = false,
    variant = 'page',
    onDirtyChange,
}: MemoFormProps) {
    const [attachments, setAttachments] = useState<File[]>([]);
    const [removedAttachmentIds, setRemovedAttachmentIds] = useState<number[]>([]);
    const keptAttachments = existingAttachments.filter(a => !removedAttachmentIds.includes(a.id));
    const [showCC, setShowCC] = useState(Boolean((initialData?.cc_ids || []).length));
    const [showBCC, setShowBCC] = useState(Boolean((initialData?.bcc_ids || []).length));
    const [showMeta, setShowMeta] = useState(false);

    const [budgetCategories, setBudgetCategories] = useState<{ id: string | number, name: string }[]>([]);
    // map: categoryId/name -> items loaded from DB
    const [categoryItems, setCategoryItems] = useState<Record<string, { id: string | number, name: string, description: string, amount: number }[]>>({});
    const [loadingCategory, setLoadingCategory] = useState<Record<string, boolean>>({});
    const [customItemMode, setCustomItemMode] = useState<Record<number, boolean>>({});
    const [departments, setDepartments] = useState<{ name: string }[]>([]);
    const [currentYear, setCurrentYear] = useState<{ id: string, name: string } | null>(null);
    // The requisition item open in the item window: a new one (removed again on Cancel),
    // or an existing one with its values before editing (restored on Cancel)
    const [editing, setEditing] = useState<{ index: number; isNew: boolean; snapshot?: any } | null>(null);

    const {
        register,
        handleSubmit,
        control,
        setValue,
        watch,
        getValues,
        setError,
        clearErrors,
        formState: { errors, isDirty }
    } = useForm<MemoFormValues>({
        resolver: zodResolver(memoSchema) as any,
        defaultValues: {
            title: initialData?.title || '',
            department: initialData?.department || '',
            category: initialData?.category || '',
            priority: initialData?.priority || 'Medium',
            memo_type: initialData?.memo_type || 'Informational',
            expiry_date: initialData?.expiry_date || '',
            content: initialData?.content || '',
            recipient_ids: initialData?.recipient_ids || [],
            cc_ids: initialData?.cc_ids || [],
            bcc_ids: initialData?.bcc_ids || [],
            year_id: initialData?.year_id || '',
            budget_category: initialData?.budget_category || '',
            other_category: initialData?.other_category || '',
            custom_category: initialData?.custom_category || '',
            budget_items: (initialData?.budget_items || []).map((i: any) => ({
                ...i,
                budget_category: i.budget_category || initialData?.budget_category || '',
                quantity: Number(i.quantity) || 1,
                amount: Number(i.amount) || 0,
                total: Number(i.total) || (Number(i.quantity) || 1) * (Number(i.amount) || 0),
                vendor: i.vendor ?? null,
                attachment_path: i.attachment_path ?? null,
            })),
        },
    });

    const { fields, append, remove } = useFieldArray({ control, name: 'budget_items' });
    const budgetItems = watch('budget_items') || [];
    // Items actually added (one still being drafted in the item window doesn't count yet)
    const addedCount = fields.length - (editing?.isNew ? 1 : 0);
    const hasRequisition = addedCount > 0;
    const grandTotal = budgetItems.reduce((acc, item) => acc + ((item.quantity || 0) * (item.amount || 0)), 0);
    const itemVendors = Array.from(new Map(
        budgetItems.filter(i => i.vendor).map(i => [i.vendor!.id, i.vendor!])
    ).values());

    const dirty = isDirty || attachments.length > 0 || removedAttachmentIds.length > 0;
    useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

    const addRequisitionItem = () => {
        const index = fields.length;
        append(emptyItem(), { shouldFocus: false });
        setEditing({ index, isNew: true });
    };

    const openItem = (index: number) => {
        setEditing({ index, isNew: false, snapshot: { ...getValues(`budget_items.${index}`) } });
    };

    const cancelItem = () => {
        if (!editing) return;
        if (editing.isNew) remove(editing.index);
        else setValue(`budget_items.${editing.index}`, editing.snapshot);
        clearErrors(`budget_items.${editing.index}` as any);
        setEditing(null);
        setTimeout(syncTopLevelCategory, 0);
    };

    const saveItem = () => {
        if (!editing) return;
        const i = editing.index;
        const item = getValues(`budget_items.${i}`);
        let ok = true;
        if (!item?.budget_category?.trim()) { setError(`budget_items.${i}.budget_category`, { message: 'Choose a budget category' }); ok = false; }
        if (!item?.name?.trim()) { setError(`budget_items.${i}.name`, { message: 'Choose or enter the item' }); ok = false; }
        if (!(Number(item?.quantity) >= 1)) { setError(`budget_items.${i}.quantity`, { message: 'Quantity must be at least 1' }); ok = false; }
        if (!ok) return;
        clearErrors(`budget_items.${i}` as any);
        setValue(`budget_items.${i}.total`, (Number(item.quantity) || 0) * (Number(item.amount) || 0));
        syncTopLevelCategory();
        setEditing(null);
    };

    const removeItem = (index: number) => {
        remove(index);
        setTimeout(syncTopLevelCategory, 0);
    };

    // Esc closes the item window (before the compose window sees it)
    useEffect(() => {
        if (!editing) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            e.preventDefault();
            cancelItem();
        };
        // On document: runs after an open vendor dialog (captured) and before Compose (window)
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing]);

    const handleRemoveRequisition = () => {
        setValue('budget_category', '');
        setValue('other_category', '');
        remove();
        setCustomItemMode({});
    };

    const loadItemsForCategory = async (catName?: string) => {
        if (!catName || !catName.trim()) return [];
        const normKey = catName.trim().toLowerCase();
        if (categoryItems[normKey] !== undefined) return categoryItems[normKey];

        setLoadingCategory(prev => ({ ...prev, [normKey]: true, [catName]: true }));
        try {
            const items = await getBudgetItemsByListId(catName.trim());
            setCategoryItems(prev => ({ ...prev, [normKey]: items, [catName]: items }));
            return items;
        } finally {
            setLoadingCategory(prev => ({ ...prev, [normKey]: false, [catName]: false }));
        }
    };

    const syncTopLevelCategory = () => {
        const currentItems = watch('budget_items') || [];
        const cats = Array.from(new Set(currentItems.map(i => i.budget_category).filter(Boolean)));
        setValue('budget_category', cats.join(', '));
    };

    useEffect(() => {
        if (initialData?.budget_items && initialData.budget_items.length > 0) {
            const uniqueCats = Array.from(new Set(initialData.budget_items.map((i: any) => i.budget_category || initialData.budget_category).filter(Boolean)));
            uniqueCats.forEach(catName => {
                if (catName) loadItemsForCategory(catName as string);
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialData]);

    useEffect(() => {
        const fetchInitialData = async () => {
            const [, categories, depts, curYear] = await Promise.all([
                getBudgetYears(),
                getBudgetItemLists(),
                getDepartments(),
                getCurrentFiscalYear()
            ]);
            setBudgetCategories(categories);
            setDepartments(depts);
            setCurrentYear(curYear);
            if (curYear) setValue('year_id', curYear.id);
        };
        fetchInitialData();
    }, [setValue]);

    const selectedRecipientIds = watch('recipient_ids') || [];
    const selectedCCIds = watch('cc_ids') || [];
    const selectedBCCIds = watch('bcc_ids') || [];

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            setAttachments(prev => [...prev, ...Array.from(e.target.files!)]);
            e.target.value = '';
        }
    };

    const toggleRecipient = (id: number, type: 'recipient_ids' | 'cc_ids' | 'bcc_ids') => {
        const current = watch(type) || [];
        setValue(type, current.includes(id) ? current.filter((rid: number) => rid !== id) : [...current, id], { shouldDirty: true });
    };

    const handleSubmission = (data: MemoFormValues, isDraft: boolean) => {
        const items = data.budget_items || [];
        const cats = Array.from(new Set(items.map(i => i.budget_category).filter(Boolean)));
        onSubmit({
            ...data,
            budget_items: items,
            is_budget_memo: items.length > 0,
            budget_category: cats.join(', ') || data.budget_category || '',
            attachments,
            removed_attachment_ids: removedAttachmentIds,
        }, isDraft);
    };

    const onInvalid = (errors: any) => {
        const findMessage = (errObj: any): string | null => {
            if (!errObj) return null;
            if (errObj.message) return errObj.message;
            for (const key in errObj) {
                const nested = findMessage(errObj[key]);
                if (nested) return nested;
            }
            return null;
        };
        const message = findMessage(errors);
        toast.error(message || 'Please complete all required fields correctly.');
    };

    const totalSelected = selectedRecipientIds.length + selectedCCIds.length + selectedBCCIds.length;
    const isModal = variant === 'modal';

    const renderItemFields = (field: { id: string }, index: number) => {
        const itemCat = watch(`budget_items.${index}.budget_category`) || '';
        const normCat = itemCat.trim().toLowerCase();
        const availableItems = itemCat ? (categoryItems[normCat] || categoryItems[itemCat] || []) : [];
        const isCatLoading = Boolean(itemCat && (loadingCategory[normCat] || loadingCategory[itemCat]));
        const isCustom = Boolean(customItemMode[index] || (itemCat && !isCatLoading && availableItems.length === 0));
        const resetItem = () => {
            setValue(`budget_items.${index}.name`, '');
            setValue(`budget_items.${index}.description`, '');
            setValue(`budget_items.${index}.amount`, 0);
            setValue(`budget_items.${index}.total`, 0);
        };
        const newFile = watch(`budget_items.${index}.file`) as File | null | undefined;
        const savedFile = watch(`budget_items.${index}.attachment_path`);

        return (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    {/* Category */}
                    <div className="md:col-span-5 space-y-1.5">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            Budget Category <span className="text-red-500">*</span>
                        </label>
                        <select
                            {...register(`budget_items.${index}.budget_category`, {
                                onChange: async (e) => {
                                    const selectedCatName = e.target.value;
                                    resetItem();
                                    setCustomItemMode(prev => ({ ...prev, [index]: false }));
                                    if (selectedCatName) await loadItemsForCategory(selectedCatName);
                                    syncTopLevelCategory();
                                }
                            })}
                            className={cn(
                                'w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none transition-colors',
                                errors.budget_items?.[index]?.budget_category && 'border-red-400 bg-red-50/20'
                            )}
                        >
                            <option value="">Select category…</option>
                            {budgetCategories.map(c => (
                                <option key={c.id} value={c.name}>{c.name}</option>
                            ))}
                        </select>
                        {errors.budget_items?.[index]?.budget_category && (
                            <p className="text-[10px] text-red-500 font-bold">{errors.budget_items[index]?.budget_category?.message}</p>
                        )}
                    </div>

                    {/* Item */}
                    <div className="md:col-span-5 space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                                Budget Item <span className="text-red-500">*</span>
                            </label>
                            {itemCat && availableItems.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCustomItemMode(prev => ({ ...prev, [index]: !isCustom }));
                                        resetItem();
                                    }}
                                    className="text-[10px] font-semibold text-blue-600 hover:text-blue-700 underline"
                                >
                                    {isCustom ? 'Select from list' : 'Custom item'}
                                </button>
                            )}
                        </div>

                        {isCustom ? (
                            <input
                                type="text"
                                {...register(`budget_items.${index}.name`)}
                                placeholder={availableItems.length === 0 && itemCat ? `Item under ${itemCat}` : 'Item name'}
                                className={cn(
                                    'w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none transition-colors',
                                    errors.budget_items?.[index]?.name && 'border-red-400 bg-red-50/20'
                                )}
                            />
                        ) : (
                            <select
                                value={watch(`budget_items.${index}.name`) || ''}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === '__custom__') {
                                        setCustomItemMode(prev => ({ ...prev, [index]: true }));
                                        resetItem();
                                        return;
                                    }
                                    setValue(`budget_items.${index}.name`, val, { shouldDirty: true });
                                    const matched = availableItems.find(i => i.name === val);
                                    if (matched) {
                                        setValue(`budget_items.${index}.description`, matched.description || '');
                                        setValue(`budget_items.${index}.amount`, matched.amount || 0);
                                        const q = watch(`budget_items.${index}.quantity`) || 1;
                                        setValue(`budget_items.${index}.total`, q * (matched.amount || 0));
                                    }
                                }}
                                disabled={!itemCat || isCatLoading}
                                className={cn(
                                    'w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none transition-colors',
                                    (!itemCat || isCatLoading) && 'opacity-60 cursor-not-allowed',
                                    errors.budget_items?.[index]?.name && 'border-red-400 bg-red-50/20'
                                )}
                            >
                                <option value="">
                                    {isCatLoading
                                        ? `Loading items for ${itemCat}…`
                                        : !itemCat
                                            ? 'Select a category first'
                                            : `Select item (${availableItems.length} available)…`}
                                </option>
                                {availableItems.map((item) => (
                                    <option key={item.id} value={item.name}>
                                        {item.name} {item.amount > 0 ? `(₦${item.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })})` : ''}
                                    </option>
                                ))}
                                {itemCat && availableItems.length > 0 && (
                                    <option value="__custom__">Enter a custom item…</option>
                                )}
                            </select>
                        )}
                        {errors.budget_items?.[index]?.name && (
                            <p className="text-[10px] text-red-500 font-bold">{errors.budget_items[index]?.name?.message}</p>
                        )}
                    </div>

                    {/* Quantity */}
                    <div className="md:col-span-2 space-y-1.5">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            Qty <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="number"
                            min={1}
                            {...register(`budget_items.${index}.quantity`, { valueAsNumber: true })}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none transition-colors text-center tabular-nums"
                            onChange={(e) => {
                                const raw = e.target.value;
                                const val = raw === '' ? 1 : parseInt(raw);
                                setValue(`budget_items.${index}.quantity`, val as any, { shouldDirty: true });
                                const q = typeof val === 'number' && !isNaN(val) ? val : 0;
                                const a = watch(`budget_items.${index}.amount`) || 0;
                                setValue(`budget_items.${index}.total`, q * a);
                            }}
                        />
                        {errors.budget_items?.[index]?.quantity && (
                            <p className="text-[10px] text-red-500 font-bold">{errors.budget_items[index]?.quantity?.message}</p>
                        )}
                    </div>

                    {/* Description: read-only from the catalogue, editable for a custom item */}
                    {watch(`budget_items.${index}.description`) && !isCustom && (
                        <div className="md:col-span-12 space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Item Description</label>
                            <div className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-2.5 text-xs text-slate-600">
                                {watch(`budget_items.${index}.description`)}
                            </div>
                            <input type="hidden" {...register(`budget_items.${index}.description`)} />
                        </div>
                    )}
                    {isCustom && (
                        <div className="md:col-span-12 space-y-1.5">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Description / Specifications (optional)</label>
                            <textarea
                                {...register(`budget_items.${index}.description`)}
                                rows={2}
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs focus:border-emerald-500 outline-none transition-colors resize-none"
                                placeholder="Details, specs or model"
                            />
                        </div>
                    )}

                    {/* Vendor for this item */}
                    <div className="md:col-span-6 space-y-1.5 min-w-0">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Vendor (optional)</label>
                        <Controller
                            name={`budget_items.${index}.vendor`}
                            control={control}
                            render={({ field: vf }) => (
                                <VendorPicker
                                    value={vf.value ?? null}
                                    onChange={v => vf.onChange(v)}
                                    canManage={canManageVendors}
                                    placeholder="Who supplies this item?"
                                    compact
                                />
                            )}
                        />
                    </div>

                    {/* Unit price */}
                    <div className="md:col-span-3 space-y-1.5">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            Unit Price (NGN) <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min={0}
                            {...register(`budget_items.${index}.amount`, {
                                valueAsNumber: true,
                                onChange: (e) => {
                                    const a = parseFloat(e.target.value) || 0;
                                    const q = watch(`budget_items.${index}.quantity`) || 1;
                                    setValue(`budget_items.${index}.total`, q * a);
                                }
                            })}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none transition-colors tabular-nums"
                            placeholder="0.00"
                        />
                    </div>

                    {/* Subtotal */}
                    <div className="md:col-span-3 space-y-1.5">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Sub-Total (NGN)</label>
                        <div className="w-full bg-emerald-50 border border-emerald-200/80 rounded-xl px-4 py-2.5 text-xs font-black text-emerald-700 text-right tabular-nums">
                            {((watch(`budget_items.${index}.quantity`) || 0) * (watch(`budget_items.${index}.amount`) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </div>
                        <input type="hidden" {...register(`budget_items.${index}.total`, { valueAsNumber: true })} />
                    </div>

                    {/* Invoice / quotation */}
                    <div className="md:col-span-12 min-w-0 flex items-center gap-3 flex-wrap">
                        <input
                            type="file"
                            id={`budget-item-file-${field.id}`}
                            className="hidden"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) setValue(`budget_items.${index}.file`, file, { shouldDirty: true });
                            }}
                        />
                        <label
                            htmlFor={`budget-item-file-${field.id}`}
                            className={cn(
                                'flex items-center gap-2 px-3.5 py-2 border rounded-xl text-[11px] font-semibold cursor-pointer transition-colors min-w-0 break-all',
                                newFile || savedFile
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                            )}
                        >
                            <Paperclip size={12} className="shrink-0" />
                            {newFile?.name || fileNameOf(savedFile) || 'Attach invoice / quotation (optional)'}
                        </label>
                        {(newFile || savedFile) && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (newFile) setValue(`budget_items.${index}.file`, null, { shouldDirty: true });
                                    else setValue(`budget_items.${index}.attachment_path`, null, { shouldDirty: true });
                                }}
                                className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg transition-colors"
                                aria-label="Remove item attachment"
                            >
                                <X size={12} />
                            </button>
                        )}
                    </div>
                </div>
        );
    };

    return (
        <form
            className={cn('w-full font-sans', isModal ? 'h-full flex flex-col min-h-0' : 'pb-20')}
            onSubmit={e => e.preventDefault()}
        >
            <div className={cn(
                'bg-white flex flex-col',
                isModal ? 'flex-1 min-h-0' : 'border border-slate-200 rounded-xl shadow-sm'
            )}>
                {/* Scrolling body */}
                <div className={cn(isModal && 'flex-1 min-h-0 overflow-y-auto')}>
                    {/* Hidden form sync fields */}
                    <input type="hidden" {...register('year_id')} />
                    <input type="hidden" {...register('budget_category')} />

                    {/* Header lines: To / CC / BCC / Subject (Gmail style) */}
                    <div className="px-5 sm:px-6">
                        <RecipientRow
                            label="To"
                            fieldKey="recipient_ids"
                            recipients={recipients}
                            selectedIds={selectedRecipientIds}
                            onToggle={toggleRecipient}
                            color="blue"
                            trailing={
                                <div className="flex items-center gap-2 mt-1 shrink-0 text-sm text-slate-500">
                                    {!showCC && <button type="button" onClick={() => setShowCC(true)} className="hover:text-[#0b2a5b] hover:underline">Cc</button>}
                                    {!showBCC && <button type="button" onClick={() => setShowBCC(true)} className="hover:text-[#0b2a5b] hover:underline">Bcc</button>}
                                </div>
                            }
                        />
                        {errors.recipient_ids && (
                            <p className="text-[11px] text-red-500 font-bold flex items-center gap-1 py-1">
                                <AlertCircle size={11} /> {errors.recipient_ids.message}
                            </p>
                        )}
                        {showCC && (
                            <RecipientRow label="Cc" fieldKey="cc_ids" recipients={recipients} selectedIds={selectedCCIds} onToggle={toggleRecipient} color="slate" />
                        )}
                        {showBCC && (
                            <RecipientRow label="Bcc" fieldKey="bcc_ids" recipients={recipients} selectedIds={selectedBCCIds} onToggle={toggleRecipient} color="purple" />
                        )}

                        <div className="flex items-center gap-3 py-2 border-b border-slate-100">
                            <label htmlFor="memo-title" className="text-sm text-slate-500 shrink-0 w-14">Subject</label>
                            <input
                                id="memo-title"
                                {...register('title')}
                                className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold text-[#0b2a5b] py-1"
                            />
                        </div>
                        {errors.title && (
                            <p className="text-[11px] text-red-500 font-bold flex items-center gap-1 py-1">
                                <AlertCircle size={11} /> {errors.title.message}
                            </p>
                        )}

                        {/* Memo details: collapsible */}
                        <div className="border-b border-slate-100">
                            <button
                                type="button"
                                onClick={() => setShowMeta(v => !v)}
                                aria-expanded={showMeta}
                                className="flex items-center gap-3 py-2.5 text-sm text-slate-500 hover:text-slate-700 transition-colors w-full text-left"
                            >
                                <span className="w-14 shrink-0">Details</span>
                                <span className={cn('text-xs truncate', (errors.department || errors.category || errors.custom_category) ? 'text-red-500 font-semibold' : 'text-slate-400')}>
                                    {(errors.department || errors.category || errors.custom_category)
                                        ? 'Department and category are required'
                                        : `${watch('department') || 'No department'} · ${watch('category') || 'No category'} · ${watch('priority')} priority · ${watch('memo_type')}`}
                                </span>
                                <ChevronDown size={14} className={cn('ml-auto shrink-0 transition-transform', showMeta && 'rotate-180')} />
                            </button>
                            {showMeta && (
                                <div className="pb-4 pt-1 grid grid-cols-2 md:grid-cols-4 gap-4 animate-in slide-in-from-top-2 duration-200">
                                    <div className="col-span-2 space-y-1.5">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Department</label>
                                        <select
                                            {...register('department')}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold focus:border-blue-400 outline-none transition-colors"
                                        >
                                            <option value="">Select department…</option>
                                            {departments.map((dept, idx) => (
                                                <option key={idx} value={dept.name}>{dept.name}</option>
                                            ))}
                                        </select>
                                        {errors.department && <p className="text-[10px] text-red-500 font-bold">{errors.department.message}</p>}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Category</label>
                                        <select
                                            {...register('category')}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold focus:border-blue-400 outline-none transition-colors"
                                        >
                                            <option value="">Select…</option>
                                            <option value="Maintenance">Maintenance</option>
                                            <option value="Exams">Exams</option>
                                            <option value="Plumbing">Plumbing</option>
                                            <option value="Leave Request">Leave Request</option>
                                            <option value="Strategic Policy">Strategic Policy</option>
                                            <option value="General">General</option>
                                            <option value="Others">Others</option>
                                        </select>
                                        {errors.category && <p className="text-[10px] text-red-500 font-bold">{errors.category.message}</p>}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Priority</label>
                                        <select
                                            {...register('priority')}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold focus:border-blue-400 outline-none transition-colors"
                                        >
                                            <option value="Low">Low</option>
                                            <option value="Medium">Medium</option>
                                            <option value="High">High</option>
                                        </select>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Type</label>
                                        <select
                                            {...register('memo_type')}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold focus:border-blue-400 outline-none transition-colors"
                                        >
                                            <option value="Informational">Informational</option>
                                            <option value="Approval">Approval</option>
                                            <option value="Action">Action</option>
                                        </select>
                                    </div>

                                    {watch('category') === 'Others' && (
                                        <div className="col-span-2 space-y-1.5 animate-in slide-in-from-top-1">
                                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Specify Category</label>
                                            <input
                                                {...register('custom_category')}
                                                placeholder="Custom category"
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold focus:border-blue-400 outline-none transition-colors"
                                            />
                                            {errors.custom_category && <p className="text-[10px] text-red-500 font-bold">{errors.custom_category.message}</p>}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Rich text body */}
                    <div className="px-5 sm:px-6 pt-3 pb-3">
                        <Controller
                            name="content"
                            control={control}
                            render={({ field }) => (
                                <RichTextEditor
                                    content={field.value}
                                    onChange={field.onChange}
                                    className={cn('rounded-xl border-0', errors.content && 'border-red-200')}
                                />
                            )}
                        />
                        {errors.content && (
                            <p className="text-[11px] text-red-500 font-bold flex items-center gap-1 mt-2">
                                <AlertCircle size={11} /> {errors.content.message}
                            </p>
                        )}
                    </div>

                    {/* Attachments list */}
                    {(attachments.length > 0 || keptAttachments.length > 0) && (
                        <div className="px-5 sm:px-6 py-3">
                            <div className="flex flex-wrap gap-2">
                                {keptAttachments.map(file => (
                                    <div key={`existing-${file.id}`} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                                        <Paperclip size={12} className="text-slate-400 shrink-0" />
                                        <span className="text-[11px] font-semibold text-slate-600 max-w-[180px] truncate">{file.file_name}</span>
                                        {!!file.file_size && <span className="text-[10px] text-slate-400">{(file.file_size / 1024).toFixed(0)}KB</span>}
                                        <button
                                            type="button"
                                            aria-label={`Remove ${file.file_name}`}
                                            onClick={() => setRemovedAttachmentIds(prev => [...prev, file.id])}
                                            className="text-slate-300 hover:text-red-500 transition-colors"
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                ))}
                                {attachments.map((file, idx) => (
                                    <div key={idx} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                                        <Paperclip size={12} className="text-slate-400 shrink-0" />
                                        <span className="text-[11px] font-semibold text-slate-600 max-w-[180px] truncate">{file.name}</span>
                                        <span className="text-[10px] text-slate-400">{(file.size / 1024).toFixed(0)}KB</span>
                                        <button
                                            type="button"
                                            aria-label={`Remove ${file.name}`}
                                            onClick={() => setAttachments(prev => prev.filter((_, i) => i !== idx))}
                                            className="text-slate-300 hover:text-red-500 transition-colors"
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ── No requisition yet: a clear invitation to add one ── */}
                    {!hasRequisition && (
                        <div className="px-5 sm:px-6 pb-5 pt-1">
                            <button
                                type="button"
                                onClick={addRequisitionItem}
                                className="group w-full flex items-center gap-4 rounded-2xl border-2 border-dashed border-emerald-300 bg-gradient-to-r from-emerald-50 to-emerald-50/30 px-5 py-4 text-left hover:border-emerald-500 hover:from-emerald-100/70 transition-colors"
                            >
                                <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/25 group-hover:scale-105 transition-transform">
                                    <Wallet size={20} />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold text-emerald-900">Add Financial Requisition</span>
                                    <span className="block text-xs text-emerald-800/70 mt-0.5">
                                        Procuring or paying for something? List the items, quantities and prices, and the vendor for each. This makes it a budget memo.
                                    </span>
                                </span>
                                <span className="hidden sm:flex items-center gap-1.5 shrink-0 rounded-full bg-emerald-600 text-white px-4 py-2 text-xs font-bold shadow-sm group-hover:bg-emerald-700 transition-colors">
                                    <Plus size={14} /> Add items
                                </span>
                            </button>
                        </div>
                    )}

                    {/* ── Financial Requisition (optional; makes this a budget memo) ── */}
                    {hasRequisition && (
                        <div className="px-5 sm:px-6 pb-5 pt-1">
                            <div className="rounded-2xl border-2 border-emerald-500/70 bg-emerald-50/40 overflow-hidden shadow-sm shadow-emerald-900/5">
                                <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white">
                                    <div className="w-9 h-9 rounded-xl bg-white/15 ring-1 ring-white/30 text-white flex items-center justify-center shrink-0">
                                        <Wallet size={17} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h4 className="text-sm font-bold text-white">Financial Requisition</h4>
                                            <span className="bg-white/15 text-white border border-white/25 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                                                <Check size={10} /> FY {currentYear?.name || 'current'}
                                            </span>
                                        </div>
                                        {itemVendors.length > 0 && (
                                            <p className="text-[11px] text-emerald-50/90 flex items-center gap-1 mt-0.5 truncate">
                                                <Building2 size={11} className="shrink-0" />
                                                {itemVendors.map(v => v.name).join(', ')}
                                            </p>
                                        )}
                                    </div>
                                    <div className="ml-auto flex items-center gap-3">
                                        <div className="text-right">
                                            <p className="text-[10px] font-bold text-emerald-100 uppercase tracking-wider">Total</p>
                                            <p className="text-base font-black text-white tabular-nums">NGN {grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleRemoveRequisition}
                                            className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-white/10 text-white hover:bg-red-500 border border-white/30 hover:border-red-500 flex items-center gap-1.5 transition-colors"
                                        >
                                            <Trash2 size={12} /> Remove requisition
                                        </button>
                                    </div>
                                </div>
                                <ul className="p-3 sm:p-4 space-y-2">
                                    {fields.map((field, index) => {
                                        const it = budgetItems[index] || ({} as any);
                                        const sub = (Number(it.quantity) || 0) * (Number(it.amount) || 0);
                                        const hasDoc = Boolean(it.file || it.attachment_path);
                                        const invalid = Boolean(errors.budget_items?.[index]);
                                        if (editing?.isNew && editing.index === index) return null; // not added yet
                                        return (
                                            <li
                                                key={field.id}
                                                className={cn(
                                                    'group flex items-stretch rounded-xl border bg-white shadow-sm transition-colors',
                                                    invalid ? 'border-red-300' : 'border-slate-200 hover:border-emerald-400'
                                                )}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => openItem(index)}
                                                    className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-3 text-left rounded-l-xl"
                                                    title="View or edit this item"
                                                >
                                                    <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-black flex items-center justify-center shrink-0">
                                                        {index + 1}
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="flex items-center gap-2 flex-wrap">
                                                            <span className="text-sm font-bold text-[#0b2a5b] truncate">{it.name || 'Untitled item'}</span>
                                                            {it.budget_category && (
                                                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                                                    {it.budget_category}
                                                                </span>
                                                            )}
                                                            {invalid && <span className="text-[10px] font-bold text-red-500">Incomplete</span>}
                                                        </span>
                                                        <span className="flex items-center gap-x-3 gap-y-0.5 flex-wrap text-[11px] text-slate-500 mt-0.5">
                                                            <span className="flex items-center gap-1">
                                                                <Building2 size={11} className="shrink-0" />
                                                                {it.vendor?.name || <span className="italic text-slate-400">No vendor</span>}
                                                            </span>
                                                            <span className="tabular-nums">{Number(it.quantity) || 0} × ₦{(Number(it.amount) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                                                            {hasDoc && <span className="flex items-center gap-1 text-emerald-700"><Paperclip size={11} /> Invoice</span>}
                                                        </span>
                                                    </span>
                                                    <span className="text-sm font-black text-emerald-700 tabular-nums shrink-0">
                                                        ₦{sub.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                                    </span>
                                                    <Pencil size={13} className="text-slate-300 group-hover:text-emerald-600 shrink-0 transition-colors" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => removeItem(index)}
                                                    className="px-3 border-l border-slate-100 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-r-xl transition-colors"
                                                    aria-label={`Remove ${it.name || `item ${index + 1}`}`}
                                                    title="Remove item"
                                                >
                                                    <X size={16} />
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                                <div className="px-3 sm:px-4 pb-4">
                                    <button
                                        type="button"
                                        onClick={addRequisitionItem}
                                        className="w-full px-4 py-2.5 border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-white/60 hover:bg-emerald-50 text-emerald-700 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2"
                                    >
                                        <Plus size={14} /> Add item
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Bottom toolbar (stays at the bottom of the compose window) */}
                <div className={cn(
                    'px-5 sm:px-6 py-3 border-t border-slate-100 flex items-center gap-2 flex-wrap bg-white',
                    !isModal && 'sticky bottom-0 rounded-b-xl'
                )}>
                    <button
                        type="button"
                        onClick={handleSubmit(data => handleSubmission(data, false), onInvalid)}
                        disabled={isLoading}
                        className="flex items-center gap-2 px-6 py-2.5 bg-[#0b2a5b] text-white rounded-full font-semibold text-sm shadow-md shadow-blue-900/20 hover:bg-[#1a5aa6] transition-colors disabled:opacity-50"
                    >
                        {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        Send
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit(data => handleSubmission(data, true), onInvalid)}
                        disabled={isLoading}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-full font-semibold text-sm text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
                    >
                        <Save size={14} /> Save draft
                    </button>

                    <div className="w-px h-5 bg-slate-200 mx-1" />

                    <label className="cursor-pointer flex items-center gap-2 px-3 py-2 rounded-full text-sm text-slate-600 hover:bg-slate-100 transition-colors" title="Attach files">
                        <Paperclip size={15} />
                        <span className="hidden sm:inline">Attach</span>
                        <input type="file" multiple className="hidden" onChange={handleFileChange} />
                    </label>
                    {!hasRequisition && (
                        <button
                            type="button"
                            onClick={addRequisitionItem}
                            className="flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold bg-emerald-600 text-white shadow-md shadow-emerald-600/25 hover:bg-emerald-700 transition-colors"
                            title="Add items to be procured or paid for. This makes the memo a budget memo."
                        >
                            <Wallet size={15} />
                            <span>Add financial requisition</span>
                        </button>
                    )}

                    {totalSelected > 0 && (
                        <span className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                            <UsersIcon size={13} />
                            {totalSelected} recipient{totalSelected !== 1 ? 's' : ''}
                        </span>
                    )}
                </div>
            </div>

            {/* ── Requisition item window ── */}
            {editing && fields[editing.index] && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6">
                    <div className="absolute inset-0 bg-[#0b2a5b]/40 backdrop-blur-sm animate-in fade-in duration-150" onClick={cancelItem} aria-hidden="true" />
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={editing.isNew ? 'Add requisition item' : 'Requisition item'}
                        className="relative w-full max-w-4xl max-h-[92vh] flex flex-col bg-white rounded-2xl overflow-hidden shadow-[0_30px_80px_-20px_rgba(6,78,59,0.55)] ring-1 ring-slate-900/10 animate-in fade-in zoom-in-[0.98] duration-150"
                    >
                        <div className="flex items-center gap-3 px-5 sm:px-6 h-16 shrink-0 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white">
                            <span className="w-9 h-9 rounded-xl bg-white/15 ring-1 ring-white/30 flex items-center justify-center shrink-0">
                                <Wallet size={17} />
                            </span>
                            <div className="min-w-0 flex-1">
                                <h3 className="text-[15px] font-bold truncate">
                                    {editing.isNew ? 'Add requisition item' : `Item ${editing.index + 1}: ${budgetItems[editing.index]?.name || 'Untitled'}`}
                                </h3>
                                <p className="text-[11px] text-emerald-50/90">FY {currentYear?.name || 'current'} · what is being procured or paid for, and who supplies it</p>
                            </div>
                            <button
                                type="button"
                                onClick={cancelItem}
                                className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:bg-white/15 hover:text-white transition-colors"
                                aria-label="Close"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 bg-slate-50/60">
                            {renderItemFields(fields[editing.index], editing.index)}
                        </div>

                        <div className="flex items-center gap-3 px-5 sm:px-6 py-4 border-t border-slate-100 bg-white shrink-0">
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Item total</p>
                                <p className="text-lg font-black text-emerald-700 tabular-nums">
                                    NGN {((Number(budgetItems[editing.index]?.quantity) || 0) * (Number(budgetItems[editing.index]?.amount) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </p>
                            </div>
                            <div className="ml-auto flex items-center gap-2">
                                {!editing.isNew && (
                                    <button
                                        type="button"
                                        onClick={() => { const i = editing.index; setEditing(null); removeItem(i); }}
                                        className="px-4 py-2.5 rounded-full text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors flex items-center gap-1.5"
                                    >
                                        <Trash2 size={14} /> Remove
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={cancelItem}
                                    className="px-4 py-2.5 rounded-full text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={saveItem}
                                    className="px-6 py-2.5 rounded-full text-sm font-semibold bg-emerald-600 text-white shadow-md shadow-emerald-600/25 hover:bg-emerald-700 transition-colors flex items-center gap-1.5"
                                >
                                    <Check size={15} /> {editing.isNew ? 'Add item' : 'Save item'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </form>
    );
}
