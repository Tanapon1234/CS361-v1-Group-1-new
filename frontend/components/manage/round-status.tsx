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

/** Traffic-light tones: green open, yellow past the deadline, red closed */
const TONE: Record<RoundStatus, string> = {
  open: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  overdue: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  closed: 'bg-red-50 text-red-700 ring-red-600/20',
};

/**
 * A round's state as a soft pill in a traffic-light colour with a line icon and a word. The word
 * carries the meaning; colours keep at least 4.5:1 against their tint.
 */
export function RoundStatusMark({ status }: { status: RoundStatus }) {
  const Icon = ICON[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${TONE[status]}`}
    >
      <Icon aria-hidden size={13} strokeWidth={1.75} className="shrink-0" />
      {STATUS[status].label}
    </span>
  );
}
