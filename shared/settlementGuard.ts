/**
 * Guards against recording the same repayment twice.
 *
 * A repayment recorded twice flips the balance, the app then proposes the exact
 * reverse transfer, and recording that "fixes" the sum but leaves three entries
 * (A → B, A → B, B → A) for one real transfer. Both cases are caught before saving
 * and shown to the user, who can still record on purpose.
 */
import type { SettlementDto } from './types';

export type SettlementLike = Pick<SettlementDto, 'fromTravelerId' | 'toTravelerId' | 'amountMinor' | 'currency' | 'date'> & { depositId?: string | null };

/** Minimum pause between the warning and a confirming tap, so a double tap cannot confirm it. */
export const CONFIRM_DELAY_MS = 800;

/** Entries this many days apart still count as "the same transfer". */
export const DUPLICATE_WINDOW_DAYS = 3;

function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

function sameAmountNear(s: SettlementLike, draft: SettlementLike): boolean {
  return !s.depositId && s.amountMinor === draft.amountMinor && s.currency === draft.currency && daysApart(s.date, draft.date) <= DUPLICATE_WINDOW_DAYS;
}

/** The same transfer (direction, amount, currency) was already recorded around that date. */
export function findDuplicateSettlement<T extends SettlementLike>(existing: readonly T[], draft: SettlementLike): T | undefined {
  return existing.find((s) => sameAmountNear(s, draft) && s.fromTravelerId === draft.fromTravelerId && s.toTravelerId === draft.toTravelerId);
}

/** The draft is the exact reverse of a recorded transfer – usually an earlier entry was recorded twice. */
export function findReverseSettlement<T extends SettlementLike>(existing: readonly T[], draft: SettlementLike): T | undefined {
  return existing.find((s) => sameAmountNear(s, draft) && s.fromTravelerId === draft.toTravelerId && s.toTravelerId === draft.fromTravelerId);
}
