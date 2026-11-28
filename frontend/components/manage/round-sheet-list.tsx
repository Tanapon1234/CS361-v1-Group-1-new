import { BookOpen, Clock } from 'lucide-react';
import Link from 'next/link';

import { createSubmission } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { RoundStatusMark } from '@/components/manage/round-status';
import type { RoundStatus } from '@/components/manage/round-status';
import { EmptyNote, buttonClass, linkClass, secondaryButtonClass } from '@/components/manage/ui';
import { SUBMISSION_STATUS_LABEL, formatDateTime, formatNumber, formatScore } from '@/lib/backend/labels';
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
 * Where the sheet is on its way: the four steps as words, the current one in ink with a ring,
 * the passed ones with a filled dot. A returned sheet says so in the brand colour.
 */
export function SheetPath({ status }: { status: SubmissionStatus }) {
  const at = AT[status];
  const done = status === 'dept_approved' || status === 'sent_to_faculty';
  const returned = status === 'returned';
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="text-sm">
        <span className={`font-medium ${returned ? 'text-brand' : 'text-ink'}`}>{SUBMISSION_STATUS_LABEL[status]}</span>
        {returned ? <span className="text-ink-muted"> · แก้ไขแล้วส่งอีกครั้ง</span> : null}
      </p>
      <ol
        aria-label={`ขั้นที่ ${at + 1} จาก ${PATH.length}`}
        className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-muted"
      >
        {PATH.map((step, index) => {
          const passed = index < at || done;
          const current = index === at && !done;
          return (
            <li key={step} className="flex items-center gap-1.5" aria-current={current ? 'step' : undefined}>
              {index > 0 ? <span aria-hidden className={`h-px w-3 ${passed || current ? 'bg-ink-muted' : 'bg-line'}`} /> : null}
              <span
                aria-hidden
                className={`size-1.5 shrink-0 rounded-full ${
                  passed ? 'bg-ink-muted' : current ? (returned ? 'bg-brand' : 'bg-ink') : 'border border-line'
                }`}
              />
              <span className={current ? (returned ? 'font-medium text-brand' : 'font-medium text-ink') : undefined}>
                {step}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * The same path drawn large for the "ต้องทำตอนนี้" panel: four stops on one line. The ink fill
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

/**
 * One row per evaluation round: the round with its state, due date and criteria; where my sheet
 * is; its score; and the one thing to do next. Rounds already closed are listed only when I have
 * a sheet there.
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
      {visible.map(({ round, state }) => {
        const submission = mineByRound.get(round.id);
        const needsAction = submission?.status === 'draft' || submission?.status === 'returned';
        return (
          <li
            key={round.id}
            className="grid gap-x-8 gap-y-4 py-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1.5fr)_8rem_auto] md:items-center"
          >
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="text-base font-semibold text-ink">{round.name_th}</h3>
                <RoundStatusMark status={state} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Clock aria-hidden size={14} strokeWidth={1.5} className="shrink-0" />
                  {round.submit_due_at ? `ส่งภายใน ${formatDateTime(round.submit_due_at)}` : 'ไม่กำหนดวันส่ง'}
                </span>
                <Link href={`/manage/rounds/${round.id}/criteria`} className={`${linkClass} inline-flex items-center gap-1.5 font-medium`}>
                  <BookOpen aria-hidden size={14} strokeWidth={1.5} className="shrink-0" />
                  เกณฑ์ของรอบนี้
                </Link>
              </div>
            </div>

            {submission ? (
              <>
                <SheetPath status={submission.status} />
                <div className="md:text-right">
                  <p className="text-xl font-semibold text-ink tabular-nums">{formatScore(submission.capped_total)}</p>
                  <p className="text-xs text-ink-muted tabular-nums">
                    คะแนน · หน่วยกิตสอน {formatNumber(submission.teaching_credits)}
                  </p>
                </div>
                <div className="md:justify-self-end">
                  <Link
                    href={`/manage/submissions/${submission.id}`}
                    className={`${needsAction ? buttonClass : secondaryButtonClass} w-full whitespace-nowrap md:w-auto`}
                  >
                    {submission.status === 'draft' ? 'กรอกต่อ' : submission.status === 'returned' ? 'แก้ไขใบ' : 'เปิดใบ'}
                  </Link>
                </div>
              </>
            ) : (
              // Not started: on phones the note and the button share one line; on wider
              // screens `md:contents` lets the three cells join the row's grid
              <div className="flex items-center justify-between gap-3 md:contents">
                <p className="text-sm text-ink-muted">ยังไม่ได้เริ่มกรอก</p>
                <p aria-hidden className="hidden text-right text-xl text-line md:block">
                  –
                </p>
                <div className="md:justify-self-end">
                  {mayCreate && state !== 'closed' ? (
                    // Starting a sheet is not urgent, so it stays a quiet button; red is kept
                    // for the sheet that is waiting on me (กรอกต่อ, แก้ไขใบ)
                    <ActionForm inline variant="secondary" action={createSubmission} submitLabel="เริ่มกรอก">
                      <input type="hidden" name="round_id" value={round.id} />
                    </ActionForm>
                  ) : null}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
