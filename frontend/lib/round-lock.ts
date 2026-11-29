import type { EvaluationRound, SubmissionStatus } from '@/types/backend';

/**
 * Why the owner (or staff for them) may no longer create, fill or send a sheet, or null.
 * Mirrors backend `workflow.owner_lock_reason`: a round takes work while it is open and before
 * its deadline; after the deadline a `returned` sheet may still be fixed and sent again while
 * the round is open. `status` is null when the sheet does not exist yet.
 */
export function ownerLockReason(
  round: Pick<EvaluationRound, 'is_open' | 'submit_due_at'> | null | undefined,
  status: SubmissionStatus | null,
  now: Date = new Date(),
): string | null {
  if (!round) return null;
  if (!round.is_open) return 'รอบนี้ปิดแล้ว กรอกหรือแก้ใบภาระงานไม่ได้';
  if (!round.submit_due_at || status === 'returned') return null;
  return now >= new Date(round.submit_due_at) ? 'เลยกำหนดส่งของรอบนี้แล้ว กรอกหรือแก้ใบภาระงานไม่ได้' : null;
}
