import { ArrowDownRight, ArrowUpRight, CircleAlert, CircleCheck, FileWarning, Minus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { createSubmission } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { RoundChart, RoundChartLegend } from '@/components/manage/round-chart';
import { SummaryFilters } from '@/components/manage/summary-filters';
import {
  EmptyNote,
  Notice,
  PageHeader,
  Section,
  StatusBadge,
  buttonClass,
  intParam,
  linkClass,
  param,
  secondaryButtonClass,
  withQuery,
} from '@/components/manage/ui';
import { canCreateSubmission } from '@/lib/auth/permissions';
import { getLecturerWork, getMe, settle } from '@/lib/backend/api';
import { currentLecturerId } from '@/lib/backend/client';
import { VERIFICATION_LABEL, formatDate, formatNumber, formatScore } from '@/lib/backend/labels';
import {
  type SummaryFilters as Filters,
  categoriesOf,
  categoryColor,
  deadlineOf,
  defaultRound,
  entriesOfRound,
  filterRounds,
  isFinal,
  previousRound,
  publicationsOfYear,
  roundLabel,
  shortfallOf,
} from '@/lib/round-summary';
import type { LecturerWork, WorkRound } from '@/types/backend';

const TITLE = 'สรุปภาระงานของฉัน';

export const metadata: Metadata = { title: TITLE };

export default async function WorkSummaryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lecturerId = await currentLecturerId();
  if (!lecturerId) {
    return (
      <div className="space-y-6">
        <PageHeader title={TITLE} />
        <Notice>
          ต้อง <Link href="/manage/switch-user" className={linkClass}>เลือกผู้ใช้งาน</Link> ก่อน
        </Notice>
      </div>
    );
  }

  const params = await searchParams;
  const filters: Filters = {
    status: param(params.status) === 'approved' ? 'approved' : 'all',
    yearFrom: intParam(params.from),
    yearTo: intParam(params.to),
    category: param(params.category) || undefined,
  };
  // Years are filtered here, not by the API: the rounds outside the range are still needed
  // for the year options
  const [work, me] = await Promise.all([
    getLecturerWork(lecturerId, { category: filters.category }),
    settle(getMe()),
  ]);

  const rounds = filterRounds(work.rounds, filters);
  const picked = intParam(params.round);
  const round = rounds.find((r) => r.round_id === picked) ?? defaultRound(rounds);
  const categories = categoriesOf(work.rounds);
  const years = [...new Set(work.rounds.map((r) => r.academic_year))].sort((a, b) => b - a);
  const query = {
    status: filters.status === 'all' ? undefined : filters.status,
    from: filters.yearFrom,
    to: filters.yearTo,
    category: filters.category,
  };
  const hrefOf = (roundId: number) => `${withQuery('/manage/summary', { ...query, round: roundId })}#round`;
  const categoryName = categories.find((c) => c.code === filters.category)?.name;

  return (
    <div className="space-y-8">
      <PageHeader
        title={TITLE}
        description="ใบภาระงานแต่ละรอบประเมินผ่านเกณฑ์ขั้นต่ำหรือยัง ขาดอะไร และเทียบกับรอบก่อน คะแนนทั้งหมดเป็นคะแนนหลังตัดเพดาน ตรงกับในใบภาระงาน"
      />

      <SummaryFilters
        key={JSON.stringify(query)}
        status={filters.status}
        yearFrom={filters.yearFrom}
        yearTo={filters.yearTo}
        category={filters.category}
        round={round?.round_id}
        years={years}
        categories={categories}
      />

      {!round ? (
        <EmptyNote>
          {work.rounds.length === 0
            ? 'ยังไม่มีใบภาระงาน และตอนนี้ไม่มีรอบที่เปิดรับ เมื่อมีรอบเปิด สรุปจะเริ่มแสดงที่นี่'
            : 'ไม่มีรอบที่ตรงกับตัวกรองนี้ ลองเปลี่ยนสถานะหรือช่วงปี'}
        </EmptyNote>
      ) : (
        <>
          <RoundVerdict
            round={round}
            previous={previousRound(rounds, round)}
            categoryFiltered={filters.category !== undefined}
            mayCreate={canCreateSubmission(me.data ?? null)}
          />

          <Section
            title={categoryName ? `คะแนนรายรอบ หมวด ${categoryName}` : 'คะแนนรายรอบ'}
            description="กดที่แท่งเพื่อดูรอบนั้นด้านบน แท่งจางคือใบที่ยังเปลี่ยนได้"
          >
            <div className="space-y-4">
              <RoundChart rounds={rounds} selectedId={round.round_id} category={filters.category} hrefOf={hrefOf} />
              <RoundChartLegend categories={categories} category={filters.category} />
            </div>
          </Section>

          <RoundEntries work={work} round={round} categoryName={categoryName} />
          <RoundPublications work={work} round={round} />
        </>
      )}
    </div>
  );
}

function Change({ round, previous }: { round: WorkRound; previous?: WorkRound }) {
  if (!round.submission || !previous?.submission) return null;
  const diff = round.submission.capped_total - previous.submission.capped_total;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  return (
    <p className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
      <Icon
        aria-hidden
        size={16}
        strokeWidth={1.75}
        className={diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-amber-700' : ''}
      />
      {diff === 0
        ? `เท่ากับรอบ ${roundLabel(previous)}`
        : `${diff > 0 ? 'มากกว่า' : 'น้อยกว่า'}รอบ ${roundLabel(previous)} อยู่ ${formatNumber(Math.abs(diff))} คะแนน`}
    </p>
  );
}

function Gauge({ label, value, min, unit }: { label: string; value: number; min: number; unit: string }) {
  const met = value >= min;
  const share = min > 0 ? Math.min(value / min, 1) : 1;
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className={`text-xs font-semibold ${met ? 'text-emerald-700' : 'text-amber-800'}`}>
          {met ? `ผ่าน${value > min ? ` เกิน ${formatNumber(value - min)}` : ''}` : `ขาด ${formatNumber(min - value)}`}
        </p>
      </div>
      <p className="mt-1 tabular-nums">
        <span className="text-3xl font-semibold text-ink">{formatNumber(value)}</span>
        <span className="text-sm text-ink-muted">
          {' '}
          / {formatNumber(min)} {unit}
        </span>
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-line-soft" aria-hidden>
        <div
          className={`summary-meter h-full rounded-full ${met ? 'bg-emerald-600' : 'bg-amber-500'}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
    </div>
  );
}

function RoundVerdict({
  round,
  previous,
  categoryFiltered,
  mayCreate,
}: {
  round: WorkRound;
  previous?: WorkRound;
  categoryFiltered: boolean;
  mayCreate: boolean;
}) {
  const sheet = round.submission;
  const shortfall = shortfallOf(round);
  const passed = !!shortfall && shortfall.points === 0 && shortfall.credits === 0;
  const missing = shortfall
    ? [
        shortfall.points > 0 ? `${formatNumber(shortfall.points)} คะแนน` : null,
        shortfall.credits > 0 ? `หน่วยกิตสอนอีก ${formatNumber(shortfall.credits)}` : null,
      ].filter(Boolean)
    : [];
  const sumCapped = sheet ? sheet.categories.reduce((sum, c) => sum + c.capped_score, 0) : 0;
  const overallLost = sheet ? Math.max(0, sumCapped - sheet.capped_total) : 0;

  let headline: ReactNode;
  if (!sheet) headline = round.is_open ? 'ยังไม่ได้เริ่มใบของรอบนี้' : 'ไม่ได้ยื่นใบในรอบนี้';
  else if (passed) headline = 'ผ่านเกณฑ์ขั้นต่ำทั้งสองข้อแล้ว';
  else headline = `ยังไม่ผ่านเกณฑ์ ขาดอีก ${missing.join(' และ')}`;

  return (
    <section
      id="round"
      aria-labelledby="round-verdict"
      className="scroll-mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm font-semibold text-ink">{round.name_th}</p>
          {sheet ? <StatusBadge status={sheet.status} /> : null}
          {round.is_open ? <p className="text-xs text-ink-muted">ปิดรับ {formatDate(deadlineOf(round))}</p> : null}
        </div>
        {sheet ? (
          <Link
            href={`/manage/submissions/${sheet.submission_id}`}
            className={`${!isFinal(sheet.status) && round.is_open ? buttonClass : secondaryButtonClass} min-h-10`}
          >
            เปิดใบภาระงาน
          </Link>
        ) : round.is_open && mayCreate ? (
          <ActionForm inline action={createSubmission} submitLabel="เริ่มกรอกใบของรอบนี้">
            <input type="hidden" name="round_id" value={round.round_id} />
          </ActionForm>
        ) : null}
      </div>

      <div className="mt-4 flex items-start gap-3">
        {sheet ? (
          passed ? (
            <CircleCheck aria-hidden size={28} strokeWidth={1.75} className="mt-0.5 shrink-0 text-emerald-600" />
          ) : (
            <CircleAlert aria-hidden size={28} strokeWidth={1.75} className="mt-0.5 shrink-0 text-amber-600" />
          )
        ) : null}
        <div className="min-w-0">
          <h2 id="round-verdict" className="text-xl font-semibold text-balance text-ink sm:text-2xl">
            {headline}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="text-sm text-ink-muted">
              {sheet
                ? `${isFinal(sheet.status) ? 'ผลที่อนุมัติแล้ว' : 'คะแนนจากใบที่ยังเปลี่ยนได้'} คิดจากทุกหมวด${
                    categoryFiltered ? ' ไม่ขึ้นกับตัวกรองหมวด' : ''
                  }`
                : round.is_open
                  ? 'เริ่มกรอกใบแล้วสรุปของรอบนี้จะแสดงที่นี่'
                  : 'รอบนี้ปิดไปแล้วโดยไม่มีใบภาระงานของคุณ'}
            </p>
            <Change round={round} previous={previous} />
          </div>
        </div>
      </div>

      {sheet ? (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Gauge label="คะแนนหลังตัดเพดาน" value={sheet.capped_total} min={round.min_required} unit="คะแนน" />
            <Gauge
              label="หน่วยกิตสอน"
              value={sheet.teaching_credits}
              min={round.min_teaching_credits}
              unit="หน่วยกิต"
            />
          </div>

          <div className="mt-5">
            <h3 className="text-sm font-semibold text-ink">คะแนนแต่ละหมวดเทียบเพดาน</h3>
            <ul className="mt-2 divide-y divide-line-soft">
              {sheet.categories.map((category) => {
                const lost = category.raw_score - category.capped_score;
                const share = category.cap > 0 ? Math.min(category.capped_score / category.cap, 1) : 0;
                return (
                  <li
                    key={category.code}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[14rem_minmax(0,1fr)_9rem]"
                  >
                    <p className="flex min-w-0 items-center gap-2 text-sm text-ink">
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-sm"
                        style={{ background: categoryColor(category.code) }}
                      />
                      <span className="truncate">{category.name_th}</span>
                    </p>
                    <p className="text-right text-sm tabular-nums sm:order-last">
                      <span className="font-semibold text-ink">{formatScore(category.capped_score)}</span>
                      <span className="text-ink-muted"> / {formatNumber(category.cap)}</span>
                    </p>
                    <div className="col-span-2 sm:col-span-1">
                      <div className="h-1.5 overflow-hidden rounded-full bg-line-soft" aria-hidden>
                        <div
                          className="summary-meter h-full rounded-full"
                          style={{ width: `${share * 100}%`, background: categoryColor(category.code) }}
                        />
                      </div>
                      {lost > 0 ? (
                        <p className="mt-1 text-xs font-medium text-amber-800">
                          {category.capped_score < category.cap ? 'เกินเพดานของข้อในหมวดนี้' : 'เกินเพดานหมวด'}{' '}
                          {formatNumber(lost)} คะแนน ส่วนนี้ไม่ถูกนับ
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {overallLost > 0 ? (
              <p className="mt-2 text-xs font-medium text-amber-800">
                รวมทุกหมวดเกินเพดานรวม {formatNumber(round.overall_cap)} อีก {formatNumber(overallLost)} คะแนน
                ส่วนนี้ไม่ถูกนับ
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

function RoundEntries({ work, round, categoryName }: { work: LecturerWork; round: WorkRound; categoryName?: string }) {
  if (!round.submission) return null;
  const groups = entriesOfRound(work, round.round_id);
  const withoutEvidence = groups.flatMap((g) => g.entries).filter((e) => e.evidence_count === 0).length;

  return (
    <Section
      title={`รายการในใบ รอบ ${roundLabel(round)}${categoryName ? ` หมวด ${categoryName}` : ''}`}
      description="ดูอย่างเดียว แก้ไขหรือแนบไฟล์ได้ในใบภาระงาน"
      actions={
        <Link href={`/manage/submissions/${round.submission.submission_id}`} className={linkClass}>
          เปิดใบภาระงาน
        </Link>
      }
    >
      {groups.length === 0 ? (
        <EmptyNote>{categoryName ? 'ไม่มีรายการในหมวดนี้' : 'ใบนี้ยังไม่มีรายการ'}</EmptyNote>
      ) : (
        <div className="space-y-5">
          {withoutEvidence > 0 ? (
            <p className="flex items-center gap-2 rounded-lg border border-amber-300/70 bg-amber-50/60 px-3 py-2 text-sm text-amber-900">
              <FileWarning aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />
              ยังไม่มีไฟล์หลักฐาน {withoutEvidence} รายการ ผู้ตรวจมักขอหลักฐานก่อนรับรอง
            </p>
          ) : null}
          {groups.map((group) => (
            <div key={group.code}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <span aria-hidden className="size-2.5 rounded-sm" style={{ background: categoryColor(group.code) }} />
                {group.name}
                <span className="font-normal text-ink-muted">{group.entries.length} รายการ</span>
              </h3>
              <ul className="mt-2 divide-y divide-line-soft border-y border-line-soft">
                {group.entries.map((entry) => (
                  <li
                    key={entry.entry_id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{entry.title || entry.item_label_th}</p>
                      <p className="text-xs text-ink-muted">
                        {entry.section_code} {entry.title ? entry.item_label_th : entry.section_name_th}
                        {entry.course_code ? ` · ${entry.course_code}` : ''}
                      </p>
                      {entry.evidence_count === 0 ? (
                        <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                          <FileWarning aria-hidden size={13} strokeWidth={1.75} />
                          ยังไม่มีไฟล์หลักฐาน
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-ink-muted">ไฟล์หลักฐาน {entry.evidence_count} ไฟล์</p>
                      )}
                    </div>
                    <p className="font-semibold tabular-nums text-ink">{formatScore(entry.score)}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function RoundPublications({ work, round }: { work: LecturerWork; round: WorkRound }) {
  // The API leaves publications out when a category other than academic work is filtered
  if (work.filters.category && work.filters.category !== '2') return null;
  const { all, unclaimed } = publicationsOfYear(work, round.academic_year);
  if (all.length === 0) return null;
  const unclaimedIds = new Set(unclaimed.map((p) => p.publication_id));
  const ordered = [...unclaimed, ...all.filter((p) => !unclaimedIds.has(p.publication_id))];

  return (
    <Section
      title={`ผลงานตีพิมพ์ ปีการศึกษา ${round.academic_year}`}
      description="ผลงานที่ยังไม่ได้ผูกกับรายการใดยังไม่ได้นับคะแนน ผูกได้ตอนเพิ่มหรือแก้ไขรายการในหมวดงานวิชาการ"
    >
      {unclaimed.length > 0 ? (
        <p className="mb-3 text-sm text-ink">
          <span className="font-semibold">ยังไม่ได้ผูกกับรายการ {unclaimed.length} เรื่อง</span>
          {round.submission ? (
            <>
              {' '}
              <Link href={`/manage/submissions/${round.submission.submission_id}`} className={linkClass}>
                ไปผูกในใบภาระงาน
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      <ul className="divide-y divide-line-soft border-y border-line-soft">
        {ordered.map((publication) => {
          const open = unclaimedIds.has(publication.publication_id);
          return (
            <li
              key={publication.publication_id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-ink">{publication.title}</p>
                <p className="text-xs text-ink-muted">
                  {[publication.venue, VERIFICATION_LABEL[publication.verification_status]].filter(Boolean).join(' · ')}
                </p>
              </div>
              <p className={`text-xs font-medium whitespace-nowrap ${open ? 'text-amber-800' : 'text-emerald-800'}`}>
                {open ? 'ยังไม่ได้ผูก' : 'ผูกกับรายการแล้ว'}
              </p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
