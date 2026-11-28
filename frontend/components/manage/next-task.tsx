import { ArrowRight, BookOpen, Clock } from 'lucide-react';
import Link from 'next/link';

import { createSubmission } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { SheetPath } from '@/components/manage/round-sheet-list';
import type { RoundStatus } from '@/components/manage/round-status';
import { buttonClass, linkClass, secondaryButtonClass } from '@/components/manage/ui';
import { getSubmissionSummary } from '@/lib/backend/api';
import { formatNumber, formatScore } from '@/lib/backend/labels';
import type { EvaluationRound, Submission } from '@/types/backend';

export interface RoundWithState {
  round: EvaluationRound;
  state: RoundStatus;
  daysLeft: number | null;
}

/** What the panel is about: a sheet I must work on, a round I have not started, or my latest sheet with someone else */
export type NextTask =
  | { kind: 'continue'; entry: RoundWithState; submission: Submission }
  | { kind: 'start'; entry: RoundWithState }
  | { kind: 'waiting'; entry: RoundWithState; submission: Submission };

/** Nearest deadline first; rounds without one after those that have one; then the newest year */
function byUrgency(a: RoundWithState, b: RoundWithState) {
  const da = a.daysLeft ?? Number.POSITIVE_INFINITY;
  const db = b.daysLeft ?? Number.POSITIVE_INFINITY;
  return da - db || b.round.academic_year - a.round.academic_year;
}

/**
 * The one thing to put first: a returned sheet, then a draft in a round that is still open,
 * then an open round I have not started, otherwise my latest sheet that is with a reviewer or
 * the department head. Closed rounds never lead.
 */
export function pickNextTask(rounds: RoundWithState[], mine: Submission[]): NextTask | null {
  const live = rounds.filter((entry) => entry.state !== 'closed');
  const sheetOf = (entry: RoundWithState) => mine.find((s) => s.round_id === entry.round.id);

  for (const wanted of ['returned', 'draft'] as const) {
    const hit = live.filter((entry) => sheetOf(entry)?.status === wanted).sort(byUrgency)[0];
    if (hit) return { kind: 'continue', entry: hit, submission: sheetOf(hit)! };
  }
  const notStarted = live.filter((entry) => entry.state === 'open' && !sheetOf(entry)).sort(byUrgency)[0];
  if (notStarted) return { kind: 'start', entry: notStarted };

  const withOthers = rounds
    .filter((entry) => sheetOf(entry))
    .sort((a, b) => b.round.academic_year - a.round.academic_year)[0];
  return withOthers ? { kind: 'waiting', entry: withOthers, submission: sheetOf(withOthers)! } : null;
}

function DeadlineChip({ daysLeft }: { daysLeft: number | null }) {
  const [text, tone] =
    daysLeft === null
      ? ['ไม่กำหนดวันส่ง', 'text-ink-muted']
      : daysLeft < 0
        ? ['เลยกำหนดส่งแล้ว', 'text-brand']
        : daysLeft === 0
          ? ['ส่งภายในวันนี้', 'text-amber-800']
          : [`เหลือ ${formatNumber(daysLeft)} วัน`, daysLeft <= 7 ? 'text-amber-800' : 'text-ink-muted'];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${tone}`}>
      <Clock aria-hidden size={16} strokeWidth={1.5} />
      {text}
    </span>
  );
}

/**
 * Score against the minimum as a ring: brand red while short of it, green once met. The fill
 * sweeps in once on load (globals.css `.score-ring`); reduced motion shows it at rest.
 */
function ScoreRing({ value, target }: { value: number; target: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const share = target > 0 ? Math.min(value / target, 1) : 1;
  const met = value >= target;
  return (
    <div className="relative size-36 shrink-0">
      <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden>
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--color-line-soft)" strokeWidth="10" />
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke={met ? '#059669' : 'var(--color-brand)'}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - share)}
          className="score-ring"
          style={{ ['--ring-from' as string]: c }}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="text-2xl font-semibold text-ink tabular-nums">{formatScore(value)}</span>
        {target > 0 ? (
          <span className="text-xs text-ink-muted tabular-nums">จาก {formatNumber(target)}</span>
        ) : null}
      </div>
    </div>
  );
}

/** Teaching credits as one block per required credit, filled up to what the sheet has */
function CreditMeter({ value, min }: { value: number; min: number }) {
  const blocks = Math.max(1, Math.min(Math.round(min), 12));
  const filled = Math.min(Math.floor((value / (min || 1)) * blocks), blocks);
  return (
    <div className="space-y-1.5">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink-muted">หน่วยกิตสอน</span>
        <span className="font-medium text-ink tabular-nums">
          {formatNumber(value)} / {formatNumber(min)}
        </span>
      </p>
      <div aria-hidden className="flex gap-1">
        {Array.from({ length: blocks }, (_, index) => (
          <span
            key={index}
            className={`h-1.5 flex-1 rounded-full ${index < filled ? (value >= min ? 'bg-emerald-600' : 'bg-ink') : 'bg-line-soft'}`}
          />
        ))}
      </div>
    </div>
  );
}

const LABEL: Record<NextTask['kind'], string> = {
  continue: 'ต้องทำตอนนี้',
  start: 'ต้องทำตอนนี้',
  waiting: 'ใบล่าสุดของฉัน',
};

export async function NextTaskPanel({ task, mayCreate }: { task: NextTask; mayCreate: boolean }) {
  const { round, daysLeft } = task.entry;
  const summary = task.kind === 'start' ? null : await getSubmissionSummary(task.submission.id).catch(() => null);
  const returned = task.kind === 'continue' && task.submission.status === 'returned';

  return (
    <section
      aria-labelledby="next-task-title"
      className="rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgb(35_31_32/0.04)] sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className={`text-sm font-medium ${task.kind === 'waiting' ? 'text-ink-muted' : 'text-brand'}`}>{LABEL[task.kind]}</p>
        {task.kind === 'waiting' ? null : <DeadlineChip daysLeft={daysLeft} />}
      </div>
      <h2 id="next-task-title" className="mt-1 text-xl font-semibold text-ink sm:text-2xl">
        {round.name_th}
      </h2>

      {task.kind === 'start' ? (
        <p className="mt-4 max-w-prose text-ink-muted">ยังไม่ได้เริ่มกรอกใบภาระงานของรอบนี้</p>
      ) : summary ? (
        <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-10">
          <ScoreRing value={summary.capped_total} target={summary.min_required} />
          <div className="min-w-0 flex-1 space-y-5">
            <div>
              <p className="text-lg font-semibold text-ink">
                {summary.min_required <= 0
                  ? 'รอบนี้ไม่มีเกณฑ์ขั้นต่ำ'
                  : summary.meets_min_required
                    ? 'ผ่านเกณฑ์ขั้นต่ำแล้ว'
                    : `ขาดอีก ${formatNumber(summary.min_required - summary.capped_total)} คะแนน`}
              </p>
              <p className="text-sm text-ink-muted">
                {returned ? 'ใบถูกตีกลับ แก้ไขแล้วส่งอีกครั้ง' : 'คะแนนหลังตัดเพดาน เทียบกับเกณฑ์ขั้นต่ำของรอบ'}
              </p>
            </div>
            {summary.min_teaching_credits > 0 ? (
              <CreditMeter value={summary.teaching_credits} min={summary.min_teaching_credits} />
            ) : null}
            <SheetPath status={task.submission.status} />
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <SheetPath status={task.submission.status} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line-soft pt-5">
        {task.kind === 'start' ? (
          mayCreate ? (
            <ActionForm inline large action={createSubmission} submitLabel="เริ่มกรอกภาระงาน">
              <input type="hidden" name="round_id" value={round.id} />
            </ActionForm>
          ) : null
        ) : (
          <Link
            href={`/manage/submissions/${task.submission.id}`}
            className={`${task.kind === 'continue' ? buttonClass : secondaryButtonClass} w-full gap-2 px-5 sm:w-auto`}
          >
            {task.kind === 'waiting' ? 'เปิดใบ' : returned ? 'แก้ไขใบที่ถูกตีกลับ' : 'กรอกต่อ'}
            <ArrowRight aria-hidden size={16} strokeWidth={1.75} />
          </Link>
        )}
        <Link href={`/manage/rounds/${round.id}/criteria`} className={`${linkClass} inline-flex items-center gap-1.5 text-sm font-medium`}>
          <BookOpen aria-hidden size={16} strokeWidth={1.5} />
          เกณฑ์ของรอบนี้
        </Link>
      </div>
    </section>
  );
}
