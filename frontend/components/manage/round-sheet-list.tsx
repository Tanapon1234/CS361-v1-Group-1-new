import { ArrowRight, BookOpen } from 'lucide-react';
import Link from 'next/link';

import { createSubmission } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { FocusMark, FocusRow, FocusTitle } from '@/components/manage/round-focus';
import type { RoundStatus } from '@/components/manage/round-status';
import { ownerLockReason } from '@/lib/round-lock';
import { EmptyNote, buttonClass, linkClass, secondaryButtonClass } from '@/components/manage/ui';
import { SUBMISSION_STATUS_LABEL, formatDate, formatScore } from '@/lib/backend/labels';
import type { EvaluationRound, Submission, SubmissionStatus } from '@/types/backend';

/** The approval path in the words people use for it (app/v3/services/workflow.py) */
const PATH = ['กรอกและส่ง', 'ผู้ตรวจ', 'หัวหน้าสาขา', 'ส่งคณะ'] as const;

/** Which step of PATH the sheet is at (0-based); `done` once it has left the department */
const AT: Record<SubmissionStatus, number> = {
  draft: 0,
  returned: 0,
  submitted: 1,
  assessing: 2,
  dept_review: 2, // the old committee step, kept for sheets already there
  dept_approved: 3,
  sent_to_faculty: 3,
};

/**
 * The approval path drawn large for the "ต้องทำตอนนี้" panel: four stops on one line. The ink fill
 * runs from the first stop to the current one on load and the current stop ripples once
 * (globals.css `.sheet-track-*`). The current stop is brand red while the sheet waits on its owner.
 */
export function SheetTrack({ status }: { status: SubmissionStatus }) {
  const at = AT[status];
  const done = status === 'dept_approved' || status === 'sent_to_faculty';
  const mine = status === 'draft' || status === 'returned';
  const reached = done ? PATH.length - 1 : at;
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="text-ink-muted">สถานะใบ</span>
        <span className={`font-medium ${status === 'returned' ? 'text-brand' : 'text-ink'}`}>
          {SUBMISSION_STATUS_LABEL[status]}
        </span>
      </p>
      <ol aria-label={`ขั้นที่ ${at + 1} จาก ${PATH.length}`} className="relative grid grid-cols-4">
        <span aria-hidden className="absolute top-[7px] right-[12.5%] left-[12.5%] h-0.5 rounded-full bg-line-soft" />
        <span
          aria-hidden
          className="sheet-track-fill absolute top-[7px] left-[12.5%] h-0.5 origin-left rounded-full bg-ink"
          style={{ width: `${(reached / (PATH.length - 1)) * 75}%` }}
        />
        {PATH.map((step, index) => {
          const passed = index < at || done;
          const current = index === at && !done;
          return (
            <li
              key={step}
              aria-current={current ? 'step' : undefined}
              className="relative flex flex-col items-center gap-2 text-center"
            >
              <span
                aria-hidden
                className={`relative grid size-4 place-items-center rounded-full ${
                  passed
                    ? 'bg-ink'
                    : current
                      ? `border-2 bg-surface ${mine ? 'border-brand' : 'border-ink'}`
                      : 'border-2 border-line bg-surface'
                }`}
              >
                {current ? (
                  <>
                    <span className={`size-1.5 rounded-full ${mine ? 'bg-brand' : 'bg-ink'}`} />
                    <span
                      className={`sheet-track-ripple absolute -inset-0.5 rounded-full border-2 ${mine ? 'border-brand' : 'border-ink'}`}
                    />
                  </>
                ) : null}
              </span>
              <span
                className={`text-xs leading-snug ${
                  current ? (mine ? 'font-medium text-brand' : 'font-medium text-ink') : passed ? 'text-ink' : 'text-ink-muted'
                }`}
              >
                {step}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Whole days from now to the deadline: negative once it has passed, null without one */
function daysUntil(due: string | null) {
  if (!due) return null;
  return Math.ceil((new Date(due).getTime() - Date.now()) / 86_400_000);
}

/**
 * Time left as the row's one large figure. The number counts up from zero once on load
 * (globals.css `.count-up`, CSS only); the real figure is in the text for screen readers.
 */
function Countdown({ due, closed, index }: { due: string | null; closed: boolean; index: number }) {
  const days = daysUntil(due);
  if (days === null || closed) {
    return (
      <div>
        <p aria-hidden className="text-2xl leading-none font-semibold text-line">–</p>
        <p className="mt-1.5 text-xs text-ink-muted">{closed ? 'รอบปิดแล้ว' : 'ไม่กำหนดวันส่ง'}</p>
      </div>
    );
  }
  const late = days < 0;
  const value = Math.abs(days);
  const tone = late ? 'text-amber-800' : days <= 7 ? 'text-brand' : 'text-ink';
  return (
    <div>
      <p className={`flex items-baseline gap-1 leading-none ${tone}`}>
        <span className="sr-only">{late ? `เลยกำหนด ${value} วัน` : `เหลือ ${value} วัน`}</span>
        <span aria-hidden className="text-sm font-medium">
          {late ? 'เลย' : 'เหลือ'}
        </span>
        <span
          aria-hidden
          className="count-up text-2xl font-semibold tabular-nums"
          style={{ ['--to' as string]: value, ['--i' as string]: index }}
        />
        <span aria-hidden className="text-sm font-medium">
          วัน
        </span>
      </p>
      <p className="mt-1.5 text-xs text-ink-muted">
        {late ? 'กำหนดส่ง' : 'ส่งภายใน'} {formatDate(due)}
      </p>
    </div>
  );
}

/**
 * My sheet in a round, compactly: its state and score in words and the four steps of the path
 * as four short segments that fill in on load. No sheet yet: empty segments.
 */
function SheetMeter({ submission, index }: { submission: Submission | undefined; index: number }) {
  const status = submission?.status;
  const done = status === 'dept_approved' || status === 'sent_to_faculty';
  const filled = !status ? 0 : done ? PATH.length : AT[status] + 1;
  const mine = status === 'draft' || status === 'returned';
  return (
    <div className="min-w-0 space-y-2">
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        {submission ? (
          <>
            <span className={`font-medium ${status === 'returned' ? 'text-brand' : 'text-ink'}`}>
              {SUBMISSION_STATUS_LABEL[submission.status]}
            </span>
            <span className="text-ink-muted tabular-nums">{formatScore(submission.capped_total)} คะแนน</span>
          </>
        ) : (
          <span className="text-ink-muted">ยังไม่มีใบ</span>
        )}
      </p>
      <div
        role="img"
        aria-label={submission ? `ขั้นที่ ${Math.min(filled, PATH.length)} จาก ${PATH.length}: ${PATH[Math.min(filled, PATH.length) - 1]}` : 'ยังไม่เริ่ม'}
        className="grid max-w-56 grid-cols-4 gap-1"
      >
        {PATH.map((step, stepIndex) => (
          <span key={step} className="h-1 overflow-hidden rounded-full bg-line">
            {stepIndex < filled ? (
              <span
                className={`meter-fill block h-full rounded-full ${
                  stepIndex === filled - 1 && mine ? 'bg-brand' : 'bg-ink'
                }`}
                style={{ ['--d' as string]: `${index * 60 + stepIndex * 90 + 200}ms` }}
              />
            ) : null}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * One row per evaluation round: the round and its state; time left as a large counting figure;
 * my sheet as a short meter; and the one thing to do next. Rows settle in one after another on
 * load. Rounds already closed are listed only when I have a sheet there.
 */
export function RoundSheetList({
  rounds,
  mine,
  mayCreate,
}: {
  rounds: { round: EvaluationRound; state: RoundStatus }[];
  mine: Submission[];
  mayCreate: boolean;
}) {
  const mineByRound = new Map(mine.map((submission) => [submission.round_id, submission]));
  const visible = rounds.filter(({ round, state }) => state !== 'closed' || mineByRound.has(round.id));

  if (visible.length === 0) return <EmptyNote>ยังไม่มีรอบที่เปิดให้กรอก</EmptyNote>;

  return (
    <ul className="divide-y divide-line border-y border-line">
      {visible.map(({ round, state }, index) => {
        const submission = mineByRound.get(round.id);
        // Past the deadline or closed, only a returned sheet still takes work (lib/round-lock)
        const locked = !!ownerLockReason(round, submission?.status ?? null);
        const needsAction = (submission?.status === 'draft' || submission?.status === 'returned') && !locked;
        return (
          <FocusRow
            key={round.id}
            roundId={round.id}
            style={{ ['--i' as string]: index }}
            className="round-row grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-x-6 gap-y-4 py-5 md:grid-cols-[minmax(0,1.5fr)_10rem_minmax(0,1.2fr)_8.5rem] md:items-center md:gap-x-8"
          >
            <div className="col-span-2 min-w-0 space-y-1 md:col-span-1">
              {/* Whether a round is open shows in the countdown and the action, not a badge;
                  a closed round's name just recedes */}
              <h3 className={`text-base font-semibold ${state === 'closed' ? 'text-ink-muted' : 'text-ink'}`}>
                <FocusTitle roundId={round.id}>{round.name_th}</FocusTitle>
              </h3>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <FocusMark roundId={round.id} />
                <Link
                  href={`/manage/rounds/${round.id}/criteria`}
                  className={`${linkClass} inline-flex items-center gap-1.5 text-[13px] font-medium`}
                >
                  <BookOpen aria-hidden size={14} strokeWidth={1.5} className="shrink-0" />
                  เกณฑ์ของรอบนี้
                </Link>
              </div>
            </div>

            <Countdown due={round.submit_due_at} closed={state === 'closed'} index={index} />
            <SheetMeter submission={submission} index={index} />

            <div className="col-span-2 md:col-span-1 md:justify-self-end [&_button]:w-full md:[&_button]:w-auto [&_form]:block md:[&_form]:inline-block">
              {submission ? (
                <Link
                  href={`/manage/submissions/${submission.id}`}
                  className={`${needsAction ? buttonClass : secondaryButtonClass} w-full gap-2 whitespace-nowrap md:w-auto`}
                >
                  {!needsAction ? 'เปิดใบ' : submission.status === 'draft' ? 'กรอกต่อ' : 'แก้ไขใบ'}
                  <ArrowRight aria-hidden size={16} strokeWidth={1.75} />
                </Link>
              ) : mayCreate && !locked ? (
                // Starting a sheet is not urgent, so it stays a quiet button; red is kept
                // for the sheet that is waiting on me (กรอกต่อ, แก้ไขใบ)
                <ActionForm inline variant="secondary" action={createSubmission} submitLabel="เริ่มกรอก">
                  <input type="hidden" name="round_id" value={round.id} />
                </ActionForm>
              ) : null}
            </div>
          </FocusRow>
        );
      })}
    </ul>
  );
}
