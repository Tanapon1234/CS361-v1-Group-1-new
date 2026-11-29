import { ArrowRight, BookOpen, Clock } from 'lucide-react';
import { ownerLockReason } from '@/lib/round-lock';
import Link from 'next/link';

import { createSubmission } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { SheetTrack } from '@/components/manage/round-sheet-list';
import type { RoundStatus } from '@/components/manage/round-status';
import { buttonClass, linkClass, secondaryButtonClass } from '@/components/manage/ui';
import { getRubricForm, getSubmission, getSubmissionSummary } from '@/lib/backend/api';
import { formatDateTime, formatNumber, formatScore } from '@/lib/backend/labels';
import type { EvaluationRound, RubricForm, RubricFormSection, Submission, SubmissionDetail } from '@/types/backend';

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

  // A sheet past its round's deadline no longer takes work, except a returned one (lib/round-lock)
  for (const wanted of ['returned', 'draft'] as const) {
    const hit = live
      .filter((entry) => sheetOf(entry)?.status === wanted && !ownerLockReason(entry.round, wanted))
      .sort(byUrgency)[0];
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
export function ScoreRing({ value, target }: { value: number; target: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const share = target > 0 ? Math.min(value / target, 1) : 1;
  const met = value >= target;
  return (
    <div className="relative size-28 shrink-0 sm:size-36">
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
        <span className="text-xl font-semibold text-ink tabular-nums sm:text-2xl">{formatScore(value)}</span>
        {target > 0 ? (
          <span className="text-xs text-ink-muted tabular-nums">จาก {formatNumber(target)}</span>
        ) : null}
      </div>
    </div>
  );
}

/** Item id → category id, walking every section and sub-section of the rubric */
function categoryOfItem(form: RubricForm) {
  const map = new Map<number, number>();
  const walk = (categoryId: number, sections: RubricFormSection[]) => {
    for (const section of sections) {
      for (const item of section.items) map.set(item.id, categoryId);
      walk(categoryId, section.children);
    }
  };
  for (const category of form.categories) walk(category.id, category.sections);
  return map;
}

/** How many lines the sheet has in each category, in rubric order, plus the newest edit */
function sheetFacts(detail: SubmissionDetail | null, form: RubricForm | null) {
  if (!detail || !form) return null;
  const categoryOf = categoryOfItem(form);
  const counts = form.categories.map((category) => ({
    id: category.id,
    name: category.name_th,
    count: detail.entries.filter((entry) => categoryOf.get(entry.item_id) === category.id).length,
  }));
  const lastEdit = [detail.updated_at, ...detail.entries.map((entry) => entry.updated_at)].sort().at(-1) ?? null;
  return {
    counts,
    total: detail.entries.length,
    toConfirm: detail.entries.filter((entry) => !entry.confirmed_by_owner).length,
    lastEdit,
  };
}

/** One number per category; empty categories stay muted so the filled ones stand out */
function CategoryCounts({ counts, total }: { counts: { id: number; name: string; count: number }[]; total: number }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-muted">
        รายการในใบ <span className="font-medium text-ink tabular-nums">{formatNumber(total)}</span>
      </p>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-x-4 gap-y-3">
        {counts.map((category) => (
          <div key={category.id} className="flex flex-col-reverse gap-0.5">
            <dt className="text-xs leading-snug text-ink-muted">{category.name}</dt>
            <dd className={`text-2xl font-semibold tabular-nums ${category.count > 0 ? 'text-ink' : 'text-ink-muted/60'}`}>
              {formatNumber(category.count)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const LABEL: Record<NextTask['kind'], string> = {
  continue: 'ต้องทำตอนนี้',
  start: 'ต้องทำตอนนี้',
  waiting: 'ใบล่าสุดของฉัน',
};

/**
 * What the panel says about any round in the overview's slides: the lead round uses the task
 * picked for it; for the others, a sheet I can still edit is "continue", any other sheet is
 * "waiting", and no sheet is "start".
 */
export function taskForRound(entry: RoundWithState, mine: Submission[], lead: NextTask | null): NextTask {
  if (lead && lead.entry.round.id === entry.round.id) return lead;
  const submission = mine.find((s) => s.round_id === entry.round.id);
  if (!submission) return { kind: 'start', entry };
  const editable =
    (submission.status === 'draft' || submission.status === 'returned') &&
    !ownerLockReason(entry.round, submission.status);
  return { kind: editable ? 'continue' : 'waiting', entry, submission };
}

export async function NextTaskPanel({
  task,
  mayCreate,
  lead = true,
}: {
  task: NextTask;
  mayCreate: boolean;
  /** False on the other rounds' slides: the label then names the round's overview, not a task */
  lead?: boolean;
}) {
  const { round, daysLeft } = task.entry;
  const [summary, detail, form] =
    task.kind === 'start'
      ? [null, null, null]
      : await Promise.all([
          getSubmissionSummary(task.submission.id).catch(() => null),
          getSubmission(task.submission.id).catch(() => null),
          getRubricForm(round.rubric_version_id).catch(() => null),
        ]);
  const facts = sheetFacts(detail, form);
  const returned = task.kind === 'continue' && task.submission.status === 'returned';
  const sentAt = task.kind === 'waiting' ? task.submission.submitted_at : null;

  return (
    <section
      aria-labelledby={`next-task-title-${round.id}`}
      className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgb(35_31_32/0.04)] sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className={`text-sm font-medium ${!lead || task.kind === 'waiting' ? 'text-ink-muted' : 'text-brand'}`}>
          {lead ? LABEL[task.kind] : 'ภาพรวมรอบ'}
        </p>
        {task.kind === 'waiting' ? null : <DeadlineChip daysLeft={daysLeft} />}
      </div>
      <h2 id={`next-task-title-${round.id}`} className="mt-1 text-xl font-semibold text-ink sm:text-2xl">
        {round.name_th}
      </h2>

      {task.kind === 'start' ? (
        <p className="mt-4 max-w-prose text-ink-muted">
          {ownerLockReason(round, null) ?? 'ยังไม่ได้เริ่มกรอกใบภาระงานของรอบนี้'}
        </p>
      ) : (
        <>
          {summary ? (
            <div className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-6 sm:gap-x-10">
              <div className="sm:row-span-2">
                <ScoreRing value={summary.capped_total} target={summary.min_required} />
              </div>
              <div className="sm:self-end">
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
              {facts ? (
                <div className="col-span-2 sm:col-span-1 sm:col-start-2 sm:self-start">
                  <CategoryCounts counts={facts.counts} total={facts.total} />
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="mt-7">
            <SheetTrack status={task.submission.status} />
          </div>

          {facts && (facts.toConfirm > 0 || sentAt || facts.lastEdit) ? (
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
              {facts.toConfirm > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-brand">
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" />
                  รอคุณยืนยัน {formatNumber(facts.toConfirm)} รายการ
                </span>
              ) : null}
              <span>
                {sentAt ? `ส่งเมื่อ ${formatDateTime(sentAt)}` : `แก้ไขล่าสุด ${formatDateTime(facts.lastEdit)}`}
              </span>
            </p>
          ) : null}
        </>
      )}

      {/* Pushes the actions to the bottom when the card is stretched to a taller neighbour */}
      <div aria-hidden className="h-6 flex-auto" />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line-soft pt-5">
        {task.kind === 'start' ? (
          mayCreate && !ownerLockReason(round, null) ? (
            <ActionForm inline large variant={lead ? 'primary' : 'secondary'} action={createSubmission} submitLabel="เริ่มกรอกภาระงาน">
              <input type="hidden" name="round_id" value={round.id} />
            </ActionForm>
          ) : null
        ) : (
          <Link
            href={`/manage/submissions/${task.submission.id}`}
            className={`${task.kind === 'continue' && lead ? buttonClass : secondaryButtonClass} w-full gap-2 px-5 sm:w-auto`}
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
