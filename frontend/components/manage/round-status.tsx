import { Lock, LockOpen, ClockAlert, type LucideIcon } from 'lucide-react';

/** open: takes assignments; overdue: marked open but past its deadline; closed: not open */
export type RoundStatus = 'open' | 'overdue' | 'closed';

const STATUS: Record<
  RoundStatus,
  { label: string; hint: string; rail: string }
> = {
  open: {
    label: 'เปิดรับ',
    hint: '',
    rail: 'border-l-emerald-700',
  },
  overdue: {
    label: 'เลยกำหนดส่ง',
    hint: 'หมดเวลาส่งแล้ว มอบหมายไม่ได้',
    rail: 'border-l-amber-600',
  },
  closed: {
    label: 'ปิดแล้ว',
    hint: 'รอบนี้ปิดแล้ว มอบหมายไม่ได้',
    rail: 'border-l-zinc-300',
  },
};

export const roundStatusHint = (status: RoundStatus) => STATUS[status].hint;

/** Colour of the left edge of a round row or fold: the state as structure, not a tag */
export const roundStatusRail = (status: RoundStatus) => `border-l-4 ${STATUS[status].rail}`;

/** Lock open while the round takes sheets, a clock past its deadline, a lock once closed */
const ICON: Record<RoundStatus, LucideIcon> = { open: LockOpen, overdue: ClockAlert, closed: Lock };

/**
 * A round's state as a line icon and a word, no box and no coloured dot. Open and closed stay in
 * the muted text colour; only an overdue round is tinted, because that one asks for attention.
 */
export function RoundStatusMark({ status }: { status: RoundStatus }) {
  const Icon = ICON[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap ${
        status === 'overdue' ? 'font-medium text-amber-800' : 'text-ink-muted'
      }`}
    >
      <Icon aria-hidden size={14} strokeWidth={1.5} className="shrink-0" />
      {STATUS[status].label}
    </span>
  );
}
