'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Landmark, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { sendReceivedMemoToAccountant } from '@/lib/actions';
import SendToAccountantModal, { type SendToAccountantValues } from '@/components/memos/SendToAccountantModal';

interface SendToAccountantButtonProps {
    memoId: number;
    memoTitle: string;
    /** The memo's budget items total (0 when it has none) */
    requestedAmount?: number;
    /** 'banner' for the dark action banners, 'compact' for a consultation message */
    variant?: 'banner' | 'compact';
}

// Lets an approver-group member send a memo to the Accountant's finance queue:
// one they received after distribution, or one forwarded to them for input.
export default function SendToAccountantButton({ memoId, memoTitle, requestedAmount = 0, variant = 'banner' }: SendToAccountantButtonProps) {
    const router = useRouter();
    const [showConfirm, setShowConfirm] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isSent, setIsSent] = useState(false);

    const handleSend = async (values: SendToAccountantValues) => {
        setIsLoading(true);
        try {
            const result = await sendReceivedMemoToAccountant(memoId, values);
            if (result.success) {
                toast.success('Memo sent to the Accountant');
                setIsSent(true);
                setShowConfirm(false);
                router.refresh();
            } else {
                toast.error(result.error || 'Failed to send memo to the Accountant');
            }
        } catch (error) {
            console.error('Send to accountant failed:', error);
            toast.error('An unexpected error occurred');
        } finally {
            setIsLoading(false);
        }
    };

    if (isSent) {
        return (
            <div className={cn(
                'flex items-center gap-2 font-bold uppercase tracking-widest',
                variant === 'compact'
                    ? 'px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 text-[9px]'
                    : 'px-5 py-2.5 rounded-xl border border-white/20 bg-white/10 text-white text-xs'
            )}>
                <Landmark size={variant === 'compact' ? 10 : 14} />
                Sent to Accountant
            </div>
        );
    }

    return (
        <>
            <button
                onClick={() => setShowConfirm(true)}
                disabled={isLoading}
                className={cn(
                    'flex items-center transition-all uppercase tracking-widest disabled:opacity-50',
                    variant === 'compact'
                        ? 'gap-1 px-2 py-1 rounded-lg border border-amber-300 bg-amber-400 text-[#0b2a5b] hover:bg-amber-300 text-[9px] font-black'
                        : 'gap-2 px-5 py-2.5 bg-amber-400 text-[#0b2a5b] hover:bg-amber-300 rounded-xl shadow-lg shadow-amber-900/20 font-bold text-xs'
                )}
            >
                {isLoading ? <Loader2 className="animate-spin" size={variant === 'compact' ? 10 : 14} /> : <Landmark size={variant === 'compact' ? 10 : 14} />}
                Send to Accountant
            </button>
            <SendToAccountantModal
                isOpen={showConfirm}
                onClose={() => setShowConfirm(false)}
                onConfirm={handleSend}
                memoTitle={memoTitle}
                requestedAmount={requestedAmount}
                isLoading={isLoading}
            />
        </>
    );
}
