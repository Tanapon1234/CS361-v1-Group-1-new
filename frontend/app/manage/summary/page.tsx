import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  FileWarning,
  Minus,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { createSubmission } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { RoundChart, RoundChartLegend } from '@/components/manage/round-chart';
import { SummaryFilters } from '@/components/manage/summary-filters';
import { CreditSlots, ScoreRing } from '@/components/manage/summary-parts';
import {
  EmptyNote,
  Notice,
  PageHeader,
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
          ต้อง{' '}
          <Link href="/manage/switch-user" className={linkClass}>
            เลือกผู้ใช้งาน
          </Link>{' '}
          ก่อน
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
  const [work, me] = await Promise.all([getLecturerWork(lecturerId, { category: filters.category }), settle(getMe())]);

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
    <div className="space-y-6">
      <PageHeader
        title={TITLE}
        description="ใบแต่ละรอบผ่านเกณฑ์ขั้นต่ำหรือยัง ขาดอะไร และเทียบกับรอบก่อน คะแนนทุกตัวเป็นคะแนนหลังตัดเพดาน ตรงกับในใบภาระงาน"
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

          <section aria-labelledby="round-chart" className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="round-chart" className="text-base font-semibold text-ink">
                  {categoryName ? `คะแนนรายรอบ หมวด ${categoryName}` : 'คะแนนรายรอบ'}
                </h2>
                <p className="mt-1 text-xs text-ink-muted">กดแท่งเพื่อดูรอบนั้นด้านบน ชี้ที่แท่งเพื่อดูคะแนนแต่ละหมวด</p>
              </div>
              <RoundChartLegend categories={categories} category={filters.category} />
            </div>
            <RoundChart rounds={rounds} selectedId={round.round_id} category={filters.category} hrefOf={hrefOf} />
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <RoundEntries work={work} round={round} categoryName={categoryName} />
            <RoundPublications work={work} round={round} />
          </div>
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

/** Panel colours behind the ring, by verdict; the ring's sweeping cover takes the same colour */
const TONE = {
  pass: {
    panel: 'bg-[#eef7f1]',
    cover: 'text-[#eef7f1]',
    text: 'text-emerald-800',
    Icon: CircleCheck,
  },
  short: {
    panel: 'bg-[#fbf4e8]',
    cover: 'text-[#fbf4e8]',
    text: 'text-amber-800',
    Icon: CircleAlert,
  },
};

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
  const tone = TONE[passed ? 'pass' : 'short'];
  const missing = shortfall
    ? [
        shortfall.points > 0 ? `${formatNumber(shortfall.points)} คะแนน` : null,
        shortfall.credits > 0 ? `หน่วยกิตสอนอีก ${formatNumber(shortfall.credits)}` : null,
      ].filter(Boolean)
    : [];
  const sumCapped = sheet ? sheet.categories.reduce((sum, c) => sum + c.capped_score, 0) : 0;
  const overallLost = sheet ? Math.max(0, sumCapped - sheet.capped_total) : 0;
  // Where points can still go: categories below their cap, most room first
  const headroom = sheet
    ? sheet.categories
        .map((c) => ({ ...c, room: c.cap - c.capped_score }))
        .filter((c) => c.room > 0)
        .sort((a, b) => b.room - a.room)
        .slice(0, 3)
    : [];
  const sheetHref = sheet ? `/manage/submissions/${sheet.submission_id}` : undefined;

  return (
    <section
      id="round"
      aria-labelledby="round-verdict"
      className="scroll-mt-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_32px_-20px_rgb(0_0_0/0.18)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm font-semibold text-ink">{round.name_th}</p>
          {sheet ? <StatusBadge status={sheet.status} /> : null}
          {round.is_open ? (
            <p className="inline-flex items-center gap-1 text-xs text-ink-muted">
              <CalendarClock aria-hidden size={14} strokeWidth={1.75} />
              ปิดรับ {formatDate(deadlineOf(round))}
            </p>
          ) : null}
        </div>
        {sheetHref ? (
          <Link
            href={sheetHref}
            className={`${sheet && !isFinal(sheet.status) && round.is_open ? buttonClass : secondaryButtonClass} min-h-10`}
          >
            เปิดใบภาระงาน
            <ArrowRight aria-hidden size={16} strokeWidth={2} />
          </Link>
        ) : null}
      </header>

      {sheet && shortfall ? (
        <>
          <div className="grid gap-6 p-4 sm:p-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-8">
            <div className={`grid place-items-center rounded-2xl px-6 py-5 ${tone.panel}`}>
              <ScoreRing
                categories={sheet.categories}
                total={sheet.capped_total}
                min={round.min_required}
                coverClassName={tone.cover}
              />
            </div>

            <div className="min-w-0 space-y-5">
              <div>
                <p className={`inline-flex items-center gap-1.5 text-sm font-semibold ${tone.text}`}>
                  <tone.Icon aria-hidden size={18} strokeWidth={2} />
                  {passed ? 'ผ่านเกณฑ์ขั้นต่ำทั้งสองข้อแล้ว' : 'ยังไม่ผ่านเกณฑ์ขั้นต่ำ'}
                </p>
                <h2
                  id="round-verdict"
                  className="mt-1 text-2xl font-semibold text-balance text-ink sm:text-[28px] sm:leading-tight"
                >
                  {passed
                    ? sheet.capped_total > round.min_required
                      ? `เกินเกณฑ์ ${formatNumber(Math.round(sheet.capped_total - round.min_required))} คะแนน`
                      : 'ถึงเกณฑ์พอดี'
                    : `ขาดอีก ${missing.join(' และ')}`}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <p className="text-sm text-ink-muted">
                    {isFinal(sheet.status) ? 'ผลที่อนุมัติแล้ว' : 'คะแนนจากใบที่ยังเปลี่ยนได้'} คิดจากทุกหมวด
                    {categoryFiltered ? ' ไม่ขึ้นกับตัวกรองหมวด' : ''}
                  </p>
                  <Change round={round} previous={previous} />
                </div>
              </div>

              <CreditSlots credits={sheet.teaching_credits} min={round.min_teaching_credits} />

              {!passed && shortfall.points > 0 && headroom.length > 0 ? (
                <div>
                  <p className="text-sm font-medium text-ink">หมวดที่ยังเพิ่มคะแนนได้</p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {headroom.map((c) => (
                      <li key={c.code}>
                        <Link
                          href={sheetHref ?? '#'}
                          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-ink transition-[border-color,background-color] duration-150 hover:border-ink/25 hover:bg-surface-alt"
                        >
                          <span
                            aria-hidden
                            className="size-2.5 rounded-sm"
                            style={{ background: categoryColor(c.code) }}
                          />
                          {c.name_th}
                          <span className="text-ink-muted tabular-nums">อีก {formatNumber(Math.round(c.room))}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>

          <div className="border-t border-line-soft px-4 py-4 sm:px-6 sm:py-5">
            <h3 className="text-sm font-semibold text-ink">คะแนนแต่ละหมวดเทียบเพดาน</h3>
            <ul className="mt-1 divide-y divide-line-soft">
              {sheet.categories.map((category) => {
                const lost = category.raw_score - category.capped_score;
                const share = category.cap > 0 ? Math.min(category.capped_score / category.cap, 1) : 0;
                return (
                  <li
                    key={category.code}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)_8.5rem]"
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
                    <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink/[0.06]" aria-hidden>
                        <div
                          className="summary-meter h-full rounded-full"
                          style={{
                            width: `${share * 100}%`,
                            background: categoryColor(category.code),
                          }}
                        />
                      </div>
                      {lost > 0 ? (
                        <span
                          title={category.capped_score < category.cap ? 'เกินเพดานของข้อในหมวดนี้' : 'เกินเพดานหมวด'}
                          className="over-cap shrink-0 rounded-md border border-amber-300 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 tabular-nums"
                        >
                          +{formatNumber(Math.round(lost))} ไม่นับ
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {sheet.categories.some((c) => c.raw_score > c.capped_score) ? (
              <p className="mt-2 text-xs text-ink-muted">
                ป้าย “ไม่นับ” คือคะแนนที่เกินเพดานของหมวดหรือของข้อในหมวด ระบบตัดออกก่อนรวม
              </p>
            ) : null}
            {overallLost > 0 ? (
              <p className="mt-1 text-xs font-medium text-amber-800">
                รวมทุกหมวดเกินเพดานรวม {formatNumber(round.overall_cap)} อีก {formatNumber(Math.round(overallLost))} คะแนน
                ส่วนนี้ไม่ถูกนับ
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 id="round-verdict" className="text-2xl font-semibold text-ink">
              {round.is_open ? 'ยังไม่ได้เริ่มใบของรอบนี้' : 'ไม่ได้ยื่นใบในรอบนี้'}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {round.is_open
                ? `ต้องได้อย่างน้อย ${formatNumber(round.min_required)} คะแนน และหน่วยกิตสอน ${formatNumber(round.min_teaching_credits)} เริ่มกรอกแล้วสรุปจะขึ้นที่นี่`
                : 'รอบนี้ปิดไปแล้วโดยไม่มีใบภาระงานของคุณ'}
            </p>
          </div>
          {round.is_open && mayCreate ? (
            <ActionForm inline action={createSubmission} submitLabel="เริ่มกรอกใบของรอบนี้" large>
              <input type="hidden" name="round_id" value={round.round_id} />
            </ActionForm>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** A titled card, the frame shared by the lower parts of the page */
function Card({
  title,
  description,
  action,
  children,
  className = '',
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-4 sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {description ? <p className="mt-1 text-xs text-ink-muted">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function RoundEntries({ work, round, categoryName }: { work: LecturerWork; round: WorkRound; categoryName?: string }) {
  if (!round.submission) return null;
  const groups = entriesOfRound(work, round.round_id);
  const withoutEvidence = groups.flatMap((g) => g.entries).filter((e) => e.evidence_count === 0).length;

  return (
    <Card
      className={work.filters.category && work.filters.category !== '2' ? 'lg:col-span-2' : ''}
      title={`รายการในใบ รอบ ${roundLabel(round)}${categoryName ? ` หมวด ${categoryName}` : ''}`}
      description="ดูอย่างเดียว แก้ไขหรือแนบไฟล์ได้ในใบภาระงาน"
      action={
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
              <ul className="mt-2 divide-y divide-line-soft">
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
    </Card>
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
    <Card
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
      <ul className="divide-y divide-line-soft">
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
    </Card>
  );
}
