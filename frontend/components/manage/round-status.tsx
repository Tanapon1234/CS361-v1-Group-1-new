/** open: takes sheets and assignments; overdue: marked open but past its deadline; closed: not open */
export type RoundStatus = 'open' | 'overdue' | 'closed';

/**
 * Why a round can no longer take assignments, as a phrase after its deadline. A round's state is
 * never a badge: it shows in what the page lets you do (a countdown, an enabled control) and a
 * closed round's name recedes to the muted text colour.
 */
const HINT: Record<RoundStatus, string> = {
  open: '',
  overdue: 'หมดเวลาส่งแล้ว มอบหมายไม่ได้',
  closed: 'รอบนี้ปิดแล้ว มอบหมายไม่ได้',
};

export const roundStatusHint = (status: RoundStatus) => HINT[status];
