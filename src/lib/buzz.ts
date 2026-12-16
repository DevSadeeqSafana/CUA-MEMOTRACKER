'use server';

// Buzz actions: send a buzz, list the signed-in user's unseen buzzes, mark them seen.
// The rules (who may buzz whom) are in buzz-data.ts.
import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { query } from './db';
import { createNotification } from './notify';
import { UserFacingError, friendlyError, NOT_AUTHORIZED_MESSAGE } from './errors';
import { loadBuzzTargets } from './buzz-data';
import { BUZZ_COOLDOWN_SECONDS, BUZZ_NOTE_MAX, buzzWaitText, type BuzzStage } from './buzz-shared';

// DB rows are untyped mysql2 results
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const PERSON = (alias: string, hs: string) =>
    `COALESCE(CONCAT(${hs}.FirstName, ' ', IFNULL(CONCAT(${hs}.MiddleName, ' '), ''), ${hs}.Surname), ${alias}.username)`;

const isMissingTable = (e: unknown) => (e as { code?: string } | null)?.code === 'ER_NO_SUCH_TABLE';

export async function sendBuzz(memoId: number, toUserId: number, note?: string): Promise<{ success: true } | { success: false; error: string }> {
    try {
        const session = await auth();
        if (!session?.user?.id) throw new UserFacingError(NOT_AUTHORIZED_MESSAGE);
        const fromUserId = Number(session.user.id);
        memoId = Number(memoId);
        toUserId = Number(toUserId);

        // Re-check on the server: the memo must still be waiting on this person
        const { memo, targets } = await loadBuzzTargets(memoId, fromUserId);
        if (!memo) throw new UserFacingError('This memo no longer exists.');
        const target = targets.find(t => t.userId === toUserId);
        if (!target) {
            throw new UserFacingError('You can only buzz the person this memo is waiting on. It may have moved on: refresh the page to see where it is now.');
        }

        const recent = await query(
            `SELECT TIMESTAMPDIFF(SECOND, MAX(created_at), NOW()) AS ago
             FROM memo_buzzes WHERE memo_id = ? AND from_user_id = ? AND to_user_id = ?`,
            [memoId, fromUserId, toUserId]
        ) as Row[];
        const ago = recent[0]?.ago;
        if (ago != null && Number(ago) < BUZZ_COOLDOWN_SECONDS) {
            throw new UserFacingError(`You already buzzed ${target.name} on this memo today. You can buzz them again in ${buzzWaitText(BUZZ_COOLDOWN_SECONDS - Number(ago))}.`);
        }

        const cleanNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, BUZZ_NOTE_MAX) || null;
        const result = await query(
            'INSERT INTO memo_buzzes (memo_id, from_user_id, to_user_id, stage, note) VALUES (?, ?, ?, ?, ?)',
            [memoId, fromUserId, toUserId, target.stage, cleanNote]
        ) as { insertId: number };

        const sender = session.user.name || 'Someone';
        await createNotification(
            toUserId,
            memoId,
            `🔔 ${sender} buzzed you about "${memo.title}"${cleanNote ? `: ${cleanNote}` : ''}`
        );
        await query(
            'INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value) VALUES (?, ?, ?, ?, ?)',
            [fromUserId, 'BUZZ_MEMO', 'memos', memoId, JSON.stringify({ buzzId: result.insertId, toUserId, toName: target.name, stage: target.stage, note: cleanNote })]
        ).catch(e => console.error('[buzz] Audit log failed:', e));

        revalidatePath(`/dashboard/memos/${memo.uuid}`);
        return { success: true };
    } catch (error) {
        if (!(error instanceof UserFacingError)) console.error('[buzz] sendBuzz failed:', error);
        return { success: false, error: friendlyError(error, "We couldn't send the buzz. Please try again.") };
    }
}

export interface MyBuzz {
    id: number;
    memoId: number;
    memoUuid: string;
    memoTitle: string;
    referenceNumber: string;
    stage: BuzzStage;
    note: string | null;
    fromName: string;
    /** seconds since the buzz was sent */
    secondsAgo: number;
}

/** The signed-in user's unseen buzzes, newest first. */
export async function getMyBuzzes(): Promise<MyBuzz[]> {
    const session = await auth();
    if (!session?.user?.id) return [];
    try {
        const rows = await query(
            `SELECT b.id, b.memo_id, b.stage, b.note, TIMESTAMPDIFF(SECOND, b.created_at, NOW()) AS seconds_ago,
                    m.uuid, m.title, m.reference_number, ${PERSON('u', 'hs')} AS from_name
             FROM memo_buzzes b
             JOIN memos m ON m.id = b.memo_id
             JOIN memo_system_users u ON u.id = b.from_user_id
             LEFT JOIN hr_staff hs ON u.staff_id = hs.StaffID
             WHERE b.to_user_id = ? AND b.seen_at IS NULL
             ORDER BY b.created_at DESC, b.id DESC
             LIMIT 100`,
            [session.user.id]
        ) as Row[];
        return rows.map(r => ({
            id: Number(r.id),
            memoId: Number(r.memo_id),
            memoUuid: String(r.uuid),
            memoTitle: String(r.title),
            referenceNumber: String(r.reference_number || ''),
            stage: r.stage as BuzzStage,
            note: r.note ? String(r.note) : null,
            fromName: String(r.from_name || 'Someone'),
            secondsAgo: Math.max(0, Number(r.seconds_ago) || 0),
        }));
    } catch (error) {
        if (!isMissingTable(error)) console.error('[buzz] getMyBuzzes failed:', error);
        return [];
    }
}

/** Marks the given buzzes (or, with no ids, all of the user's unseen buzzes) as seen. */
export async function markBuzzesSeen(ids?: number[]): Promise<{ success: boolean }> {
    const session = await auth();
    if (!session?.user?.id) return { success: false };
    try {
        const clean = (ids || []).map(Number).filter(n => Number.isInteger(n) && n > 0);
        if (ids && clean.length === 0) return { success: true };
        if (ids) {
            await query(
                `UPDATE memo_buzzes SET seen_at = CURRENT_TIMESTAMP
                 WHERE to_user_id = ? AND seen_at IS NULL AND id IN (${clean.map(() => '?').join(',')})`,
                [session.user.id, ...clean]
            );
        } else {
            await query('UPDATE memo_buzzes SET seen_at = CURRENT_TIMESTAMP WHERE to_user_id = ? AND seen_at IS NULL', [session.user.id]);
        }
        return { success: true };
    } catch (error) {
        if (!isMissingTable(error)) console.error('[buzz] markBuzzesSeen failed:', error);
        return { success: false };
    }
}
