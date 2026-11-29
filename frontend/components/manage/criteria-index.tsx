import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { CategoryCaps } from '@/components/manage/rubric-view';
import type { RoundStatus } from '@/components/manage/round-status';
import { EmptyNote, Section, Stat, buttonClass } from '@/components/manage/ui';
import { formatDate, formatDateTime, formatNumber } from '@/lib/backend/labels';
import type { EvaluationRound, RubricForm } from '@/types/backend';

const STATUS_TEXT: Record<RoundStatus, { label: string; dot: string }> = {
  open: { label: 'เปิดรับ', dot: 'bg-emerald-600' },
  overdue: { label: 'เลยกำหนดส่ง', dot: 'bg-amber-500' },
  closed: { label: 'ปิดแล้ว', dot: 'bg-zinc-400' },
};

/** A round's state as a dot and a word: here the criteria lead, so the state stays quiet */
function QuietStatus({ status }: { status: RoundStatus }) {
  const { label, dot } = STATUS_TEXT[status];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-muted">
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

const criteriaHref = (round: EvaluationRound) => `/manage/rounds/${round.id}/criteria`;

/**
 * The round a lecturer most likely means: the open one whose work period holds today, else the
 * open one that started last, else the newest round.
 */
export function currentRound(rounds: EvaluationRound[], today = new Date().toISOString().slice(0, 10)) {
  const open = rounds.filter((round) => round.is_open);
  const byStart = (a: EvaluationRound, b: EvaluationRound) => b.period_start.localeCompare(a.period_start);
  return (
    open.find((round) => round.period_start <= today && today <= round.period_end) ??
    open.filter((round) => round.period_start <= today).sort(byStart)[0] ??
    [...rounds].sort(byStart)[0] ??
    null
  );
}

/** A lecturer's "เกณฑ์ประเมิน": the current round's criteria up front, the other rounds as a short list */
export function CriteriaIndex({
  rounds,
  current,
  form,
  stateOf,
  versionCode,
}: {
  rounds: EvaluationRound[];
  current: EvaluationRound | null;
  form: RubricForm | null;
  stateOf: (round: EvaluationRound) => RoundStatus;
  versionCode: Map<number, string>;
}) {
  if (!current) return <EmptyNote>ยังไม่มีรอบประเมิน</EmptyNote>;
  const others = rounds.filter((round) => round.id !== current.id);
  const sameVersion = others.every((round) => round.rubric_version_id === current.rubric_version_id);
  const currentCode = versionCode.get(current.rubric_version_id);

  return (
    <div className="space-y-8">
      <article className="rounded-xl border border-line p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-ink-muted">รอบปัจจุบัน</p>
            <h2 className="mt-1 text-lg font-semibold text-ink">{current.name_th}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              ผลงาน {formatDate(current.period_start)} – {formatDate(current.period_end)}
              {current.submit_due_at ? ` · ส่งภายใน ${formatDateTime(current.submit_due_at)}` : ''}
            </p>
          </div>
          <QuietStatus status={stateOf(current)} />
        </div>

        {form ? (
          <>
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="คะแนนขั้นต่ำที่ต้องได้" value={formatNumber(form.min_required)} />
              <Stat label="หน่วยกิตสอนขั้นต่ำ" value={formatNumber(form.min_teaching_credits)} />
              <Stat label="ทั้งใบนับได้ไม่เกิน" value={formatNumber(form.overall_cap)} />
              <Stat label="คะแนนฐาน" value={formatNumber(form.base_points)} />
            </div>

            {form.categories.length > 0 ? (
              <div className="mt-6">
                <CategoryCaps
                  categories={form.categories}
                  hrefFor={(category) => `${criteriaHref(current)}#category-${category.id}`}
                />
              </div>
            ) : null}
          </>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={criteriaHref(current)} className={buttonClass}>
            ดูเกณฑ์ทั้งหมด
          </Link>
          {form ? (
            <p className="text-xs text-ink-muted">
              เกณฑ์ฉบับ {form.code}
              {form.approved_meeting ? ` · อนุมัติ ${form.approved_meeting}` : ''}
              {form.approved_on ? ` (${formatDate(form.approved_on)})` : ''}
            </p>
          ) : null}
        </div>
      </article>

      {others.length > 0 ? (
        <Section
          title="รอบอื่น"
          description={sameVersion && currentCode ? `ทุกรอบใช้เกณฑ์ฉบับ ${currentCode} เหมือนกัน` : undefined}
        >
          <ul className="divide-y divide-line-soft rounded-xl border border-line">
            {others.map((round, index) => (
              <li key={round.id} className="round-row" style={{ ['--i' as string]: index }}>
                <Link
                  href={criteriaHref(round)}
                  className="group flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-alt"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{round.name_th}</span>
                    <span className="block text-xs text-ink-muted">
                      {formatDate(round.period_start)} – {formatDate(round.period_end)}
                      {!sameVersion ? ` · ฉบับ ${versionCode.get(round.rubric_version_id) ?? '–'}` : ''}
                    </span>
                  </span>
                  <QuietStatus status={stateOf(round)} />
                  <ChevronRight
                    aria-hidden
                    size={16}
                    strokeWidth={1.75}
                    className="shrink-0 text-ink-muted transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
