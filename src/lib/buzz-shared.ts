// Buzz constants and types shared by server code and client components (no database imports).

export type BuzzStage = 'Approval' | 'Accountant' | 'Acknowledgement' | 'Consultation';

/** A sender may buzz the same person on the same memo once per this many seconds. */
export const BUZZ_COOLDOWN_SECONDS = 24 * 60 * 60;
export const BUZZ_NOTE_MAX = 280;

/** How the stage reads to the person buzzed. */
export const BUZZ_STAGE_LABEL: Record<BuzzStage, string> = {
    Approval: 'Awaiting your approval',
    Accountant: 'Awaiting payment processing',
    Acknowledgement: 'Awaiting your acknowledgement',
    Consultation: 'Awaiting your input',
};

export interface BuzzTarget { userId: number; name: string; stage: BuzzStage }

/** What the memo page passes to the Buzz button for each person. */
export interface BuzzTargetView extends BuzzTarget {
    /** times this person has been buzzed on this memo (by anyone) */
    count: number;
    /** seconds until the viewer may buzz them again; 0 = now */
    waitSeconds: number;
}

/** "5h 12m" / "40m" */
export function buzzWaitText(seconds: number) {
    const h = Math.floor(seconds / 3600);
    const m = Math.max(1, Math.ceil((seconds % 3600) / 60));
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
