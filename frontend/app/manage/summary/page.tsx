import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CircleAlert,
  ChevronDown,
  CircleCheck,
  Crown,
  FileWarning,
  Minus,
  Paperclip,
  Scissors,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { createSubmission, finishEvidenceUpload, startEvidenceUpload } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { RoundChart, RoundChartLegend } from '@/components/manage/round-chart';
import { SummaryFilters } from '@/components/manage/summary-filters';
import { CategoryMatrix, CategoryMatrixKey } from '@/components/manage/category-matrix';
import { EvidenceAttach } from '@/components/manage/evidence-attach';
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
import { EDITABLE_STATUSES, VERIFICATION_LABEL, formatDate, formatNumber, formatScore } from '@/lib/backend/labels';
import {
  type SummaryFilters as Filters,
  categoriesOf,
  categoryChanges,
  categoryColor,
  cutText,
  deadlineOf,
  defaultRound,
  entriesOfRound,
  filterRounds,
  insightsOf,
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
  const [work, me] = await Promise.all([getLecturerWork(lecturerId, {}), settle(getMe())]);

  // The selected round (top card, entries) comes from every round; the filters only narrow
  // the history (chart and table), so filtering never changes what the top card says
  const allRounds = filterRounds(work.rounds, { status: 'all' });
  const history = filterRounds(work.rounds, filters);
  const picked = intParam(params.round);
  const round = allRounds.find((r) => r.round_id === picked) ?? defaultRound(allRounds);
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
  const hasPublications = !!round && publicationsOfYear(work, round.academic_year).all.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={TITLE}
        description="ใบแต่ละรอบผ่านเกณฑ์ขั้นต่ำหรือยัง งานไปหนักหมวดไหน และเปลี่ยนจากรอบก่อนแค่ไหน คะแนนทุกตัวเป็นคะแนนหลังตัดเพดาน ตรงกับในใบภาระงาน"
      />

      {!round ? (
        <EmptyNote>ยังไม่มีใบภาระงาน และตอนนี้ไม่มีรอบที่เปิดรับ เมื่อมีรอบเปิด สรุปจะเริ่มแสดงที่นี่</EmptyNote>
      ) : (
        <>
          <RoundVerdict
            round={round}
            previous={previousRound(allRounds, round)}
            mayCreate={canCreateSubmission(me.data ?? null)}
          />

          <section aria-labelledby="round-history" className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-4">
              <h2 id="round-history" className="text-base font-semibold text-ink">
                {categoryName ? `ประวัติรายรอบ หมวด ${categoryName}` : 'ประวัติรายรอบ'}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">ตัวกรองใช้กับกราฟและตารางในส่วนนี้ กดแท่งหรือหัวคอลัมน์เพื่อดูรอบนั้นด้านบน</p>
            </div>
            <SummaryFilters
              key={JSON.stringify(query)}
              status={filters.status}
              yearFrom={filters.yearFrom}
              yearTo={filters.yearTo}
              category={filters.category}
              round={round.round_id}
              years={years}
              categories={categories}
            />
            {history.length === 0 ? (
              <div className="mt-5">
                <EmptyNote>ไม่มีรอบที่ตรงกับตัวกรองนี้ ลองเปลี่ยนสถานะหรือช่วงปี</EmptyNote>
              </div>
            ) : (
              <>
                <div className="mt-6 mb-4">
                  <RoundChartLegend categories={categories} category={filters.category} />
                </div>
                <RoundChart rounds={history} selectedId={round.round_id} category={filters.category} hrefOf={hrefOf} />
                <div className="mt-6 border-t border-line-soft pt-5">
                  <h3 className="text-sm font-semibold text-ink">แต่ละหมวดในแต่ละรอบ</h3>
                  <details className="group/key mt-1 mb-3">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                      วิธีอ่านตาราง
                      <ChevronDown
                        aria-hidden
                        size={14}
                        strokeWidth={1.75}
                        className="transition-transform duration-200 group-open/key:rotate-180"
                      />
                    </summary>
                    <div className="mt-2">
                      <CategoryMatrixKey />
                    </div>
                  </details>
                  <CategoryMatrix
                    rounds={history}
                    selectedId={round.round_id}
                    category={filters.category}
                    hrefOf={hrefOf}
                  />
                </div>
              </>
            )}
          </section>

          <div
            className={`grid items-start gap-6 ${hasPublications ? 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]' : ''}`}
          >
            <RoundEntries work={work} round={round} />
            <RoundPublications work={work} round={round} />
          </div>
        </>
      )}
    </div>
  );
}

/** Capped total against the previous round with a sheet, e.g. "−680 จากรอบ 2567" */
function changeOf(round: WorkRound, previous?: WorkRound) {
  if (!round.submission || !previous?.submission) return undefined;
  return { diff: round.submission.capped_total - previous.submission.capped_total, label: roundLabel(previous) };
}

function Figure({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0 sm:px-5 sm:first:pl-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-ink tabular-nums">{children}</dd>
      {note ? <dd className="mt-2">{note}</dd> : null}
    </div>
  );
}

function Insight({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line-soft p-3">
      <dt className="flex items-center gap-1.5 text-xs text-ink-muted">
        <Icon aria-hidden size={14} strokeWidth={1.75} />
        {label}
      </dt>
      <dd className="mt-1.5">{children}</dd>
    </div>
  );
}

function InsightName({ code, name, children }: { code: string; name: string; children?: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-ink">
      <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: categoryColor(code) }} />
      <span className="min-w-0 truncate">
        {name}
        {children}
      </span>
    </p>
  );
}

function InsightNote({ children }: { children: ReactNode }) {
  return <p className="mt-0.5 text-xs text-ink-muted">{children}</p>;
}

function RoundVerdict({ round, previous, mayCreate }: { round: WorkRound; previous?: WorkRound; mayCreate: boolean }) {
  const sheet = round.submission;
  const shortfall = shortfallOf(round);
  const passed = !!shortfall && shortfall.points === 0 && shortfall.credits === 0;
  const missing = shortfall
    ? [
        shortfall.points > 0 ? `${formatNumber(Math.ceil(shortfall.points))} คะแนน` : null,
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
  const change = changeOf(round, previous);
  const changes = categoryChanges(round, previous);
  const insights = insightsOf(round, previous);
  const sheetHref = sheet ? `/manage/submissions/${sheet.submission_id}` : undefined;
  const actionable = !!sheet && !isFinal(sheet.status) && round.is_open;

  return (
    <section
      id="round"
      aria-labelledby="round-verdict"
      className="scroll-mt-6 rounded-2xl border border-line bg-surface"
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
          <Link href={sheetHref} className={`${actionable ? buttonClass : secondaryButtonClass} min-h-10`}>
            {actionable ? 'กรอกใบต่อ' : 'เปิดใบภาระงาน'}
            <ArrowRight aria-hidden size={16} strokeWidth={2} />
          </Link>
        ) : null}
      </header>

      {sheet && shortfall ? (
        <>
          <div className="grid gap-6 p-4 sm:p-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-10">
            <div className="justify-self-center">
              <ScoreRing total={sheet.capped_total} min={round.min_required} />
            </div>

            <div className="min-w-0">
              <p
                className={`inline-flex items-center gap-1.5 text-sm font-medium ${passed ? 'text-emerald-700' : 'text-brand'}`}
              >
                {passed ? (
                  <CircleCheck aria-hidden size={16} strokeWidth={2} />
                ) : (
                  <CircleAlert aria-hidden size={16} strokeWidth={2} />
                )}
                {passed ? 'ผ่านเกณฑ์ขั้นต่ำทั้งสองข้อ' : 'ยังไม่ผ่านเกณฑ์ขั้นต่ำ'}
              </p>
              <h2
                id="round-verdict"
                className="mt-1 text-2xl font-semibold text-balance text-ink sm:text-[28px] sm:leading-tight"
              >
                {passed
                  ? sheet.capped_total > round.min_required
                    ? `เกินเกณฑ์ ${formatNumber(Math.floor(sheet.capped_total - round.min_required))} คะแนน`
                    : 'ถึงเกณฑ์พอดี'
                  : `ขาดอีก ${missing.join(' และ')}`}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                {isFinal(sheet.status) ? 'ผลที่อนุมัติแล้ว' : 'คะแนนจากใบที่ยังเปลี่ยนได้'} คิดจากทุกหมวด
              </p>

              <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line-soft">
                <Figure label="คะแนนหลังตัดเพดาน">
                  {formatNumber(sheet.capped_total)}
                  <span className="text-sm font-normal text-ink-muted"> / {formatNumber(round.min_required)}</span>
                </Figure>
                <Figure
                  label="หน่วยกิตสอน"
                  note={<CreditSlots credits={sheet.teaching_credits} min={round.min_teaching_credits} />}
                >
                  {formatNumber(sheet.teaching_credits)}
                  <span className="text-sm font-normal text-ink-muted">
                    {' '}
                    / {formatNumber(round.min_teaching_credits)}
                  </span>
                </Figure>
                {change ? (
                  <Figure label={`เทียบรอบ ${change.label}`}>
                    <span className="inline-flex items-center gap-1">
                      {change.diff > 0 ? (
                        <ArrowUpRight aria-hidden size={18} strokeWidth={2} className="text-ink-muted" />
                      ) : change.diff < 0 ? (
                        <ArrowDownRight aria-hidden size={18} strokeWidth={2} className="text-ink-muted" />
                      ) : (
                        <Minus aria-hidden size={18} strokeWidth={2} className="text-ink-muted" />
                      )}
                      {change.diff > 0 ? '+' : change.diff < 0 ? '−' : ''}
                      {formatNumber(Math.round(Math.abs(change.diff)))}
                    </span>
                  </Figure>
                ) : null}
              </dl>

              {!passed && shortfall.points > 0 && headroom.length > 0 ? (
                <p className="mt-4 text-sm text-ink-muted">
                  ยังเพิ่มคะแนนได้ในหมวด{' '}
                  {headroom.map((c, index) => (
                    <span key={c.code}>
                      {index > 0 ? ', ' : ''}
                      <Link
                        href={sheetHref ?? '#'}
                        className="font-medium text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-ink"
                      >
                        {c.name_th}
                      </Link>{' '}
                      <span className="tabular-nums">(อีก {formatNumber(Math.round(c.room))})</span>
                    </span>
                  ))}
                </p>
              ) : null}
            </div>
          </div>

          <div className="border-t border-line-soft px-4 py-4 sm:px-6 sm:py-5">
            <h3 className="text-sm font-semibold text-ink">แต่ละหมวดในรอบนี้</h3>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <Insight icon={Crown} label="ทำมากที่สุด">
                {insights.top ? (
                  <>
                    <InsightName code={insights.top.code} name={insights.top.name} />
                    <InsightNote>{Math.round(insights.top.share * 100)}% ของคะแนนรอบนี้</InsightNote>
                  </>
                ) : (
                  <InsightNote>ยังไม่มีคะแนน</InsightNote>
                )}
              </Insight>
              <Insight icon={Scissors} label="เกินเพดาน ถูกตัดออก">
                {insights.overCap.length > 0 ? (
                  <>
                    <InsightName code={insights.overCap[0].code} name={insights.overCap[0].name}>
                      <span className="font-normal text-amber-800 tabular-nums">
                        {' '}
                        −{formatNumber(Math.round(insights.overCap[0].lost))}
                      </span>
                    </InsightName>
                    <InsightNote>
                      {insights.overCap[0].cuts[0] ? cutText(insights.overCap[0].cuts[0]) : ''}
                      {insights.overCap.length > 1
                        ? ` · และ${insights.overCap
                            .slice(1)
                            .map((c) => `${c.name} ${formatNumber(Math.round(c.lost))}`)
                            .join(', ')}`
                        : ''}
                    </InsightNote>
                  </>
                ) : (
                  <InsightNote>ไม่มีหมวดที่เกินเพดาน</InsightNote>
                )}
              </Insight>
              <Insight
                icon={insights.biggestMove && insights.biggestMove.diff < 0 ? TrendingDown : TrendingUp}
                label="ขยับมากที่สุด"
              >
                {insights.biggestMove ? (
                  <>
                    <InsightName code={insights.biggestMove.code} name={insights.biggestMove.name}>
                      <span className="font-normal text-ink-muted tabular-nums">
                        {' '}
                        {insights.biggestMove.diff > 0 ? '+' : '−'}
                        {formatNumber(Math.round(Math.abs(insights.biggestMove.diff)))}
                      </span>
                    </InsightName>
                    <InsightNote>เทียบรอบ {insights.biggestMove.from}</InsightNote>
                  </>
                ) : (
                  <InsightNote>{previous ? 'ทุกหมวดเท่าเดิม' : 'ยังไม่มีรอบก่อนให้เทียบ'}</InsightNote>
                )}
              </Insight>
            </dl>
            <ul className="mt-4 divide-y divide-line-soft">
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
                      {changes && Math.round(changes.get(category.code) ?? 0) !== 0 ? (
                        <span className="block text-[11px] text-ink-muted">
                          {(changes.get(category.code) ?? 0) > 0 ? '+' : '−'}
                          {formatNumber(Math.round(Math.abs(changes.get(category.code) ?? 0)))} จากรอบ{' '}
                          {previous ? roundLabel(previous) : ''}
                        </span>
                      ) : null}
                    </p>
                    <div className="col-span-2 sm:col-span-1">
                      <div className="h-1.5 overflow-hidden rounded-full bg-ink/[0.06]" aria-hidden>
                        <div
                          className="summary-meter h-full rounded-full"
                          style={{ width: `${share * 100}%`, background: categoryColor(category.code) }}
                        />
                      </div>
                      {lost > 0
                        ? category.cuts.map((cut) => (
                            <p key={`${cut.level}-${cut.code}`} className="mt-1 text-xs text-amber-800">
                              เกินเพดาน {formatNumber(Math.round(cut.before_cap - cut.counted))} ไม่นับ{' '}
                              <span className="text-ink-muted">· {cutText(cut)}</span>
                            </p>
                          ))
                        : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {overallLost > 0 ? (
              <p className="mt-2 text-xs text-amber-800">
                รวมทุกหมวดเกินเพดานรวม {formatNumber(round.overall_cap)} อีก {formatNumber(Math.round(overallLost))} คะแนน
                ส่วนนี้ไม่นับ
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

function RoundEntries({ work, round }: { work: LecturerWork; round: WorkRound }) {
  if (!round.submission) return null;
  const sheetHref = `/manage/submissions/${round.submission.submission_id}`;
  const groups = entriesOfRound(work, round.round_id);
  const entries = groups.flatMap((g) => g.entries);
  const withoutEvidence = entries.filter((e) => e.evidence_count === 0).length;
  const scoreOf = new Map(round.submission.categories.map((c) => [c.code, c]));
  // Files can be attached here while the sheet still takes changes, like on the sheet itself:
  // the round is open and the sheet is a draft or was returned
  const canAttach = round.is_open && EDITABLE_STATUSES.includes(round.submission.status);

  return (
    <Card
      title={`รายการในใบ รอบ ${roundLabel(round)}`}
      description={
        entries.length > 0
          ? `${entries.length} รายการ${withoutEvidence > 0 ? ` · ยังไม่มีไฟล์หลักฐาน ${withoutEvidence}` : ' · มีไฟล์หลักฐานครบ'}${
              canAttach ? ' · แนบไฟล์ได้จากที่นี่จนกว่าจะส่งใบ' : ' · ใบส่งแล้วหรือรอบปิดแล้ว แนบเพิ่มไม่ได้'
            }`
          : undefined
      }
      action={
        <Link href={sheetHref} className={linkClass}>
          {canAttach ? 'แก้ไขในใบ' : 'เปิดใบ'}
        </Link>
      }
    >
      {groups.length === 0 ? (
        <EmptyNote>ใบนี้ยังไม่มีรายการ</EmptyNote>
      ) : (
        <ul className="divide-y divide-line-soft border-y border-line-soft">
          {groups.map((group) => {
            const missing = group.entries.filter((e) => e.evidence_count === 0).length;
            const score = scoreOf.get(group.code);
            const raw = group.entries.reduce((sum, e) => sum + e.score, 0);
            return (
              <li key={group.code}>
                <details className="entry-group group/cat">
                  <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 py-3 transition-colors hover:bg-ink/[0.02] [&::-webkit-details-marker]:hidden">
                    <span
                      aria-hidden
                      className="size-2.5 rounded-sm"
                      style={{ background: categoryColor(group.code) }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">{group.name}</span>
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {group.entries.length} รายการ
                        {missing > 0 ? (
                          <span className="text-brand"> · ไม่มีหลักฐาน {missing}</span>
                        ) : (
                          <span> · หลักฐานครบ</span>
                        )}
                      </span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block text-sm font-semibold text-ink">
                        {formatScore(score?.capped_score ?? raw)}
                      </span>
                      {score && score.raw_score > score.capped_score ? (
                        <span className="block text-[11px] text-ink-muted">
                          จาก {formatNumber(Math.round(score.raw_score))}
                        </span>
                      ) : null}
                    </span>
                    <ChevronDown
                      aria-hidden
                      size={16}
                      strokeWidth={1.75}
                      className="text-ink-muted transition-transform duration-200 group-open/cat:rotate-180"
                    />
                  </summary>
                  <ul className="mb-3 ml-5 overflow-hidden rounded-xl border border-line-soft">
                    {group.entries.map((entry) => (
                      <li
                        key={entry.entry_id}
                        className={`grid items-center gap-x-3 border-t border-line-soft px-3 py-2.5 first:border-t-0 ${
                          canAttach ? 'grid-cols-[minmax(0,1fr)_auto_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink" title={entry.title || entry.item_label_th}>
                            {entry.title || entry.item_label_th}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                            <span className="tabular-nums">{entry.section_code}</span>
                            <span className="truncate">
                              {entry.title ? entry.item_label_th : entry.section_name_th}
                            </span>
                            {entry.evidence_count === 0 ? (
                              <span className={`inline-flex items-center gap-1 ${canAttach ? '' : 'text-brand'}`}>
                                <FileWarning aria-hidden size={12} strokeWidth={1.75} />
                                ไม่มีหลักฐาน
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <Paperclip aria-hidden size={12} strokeWidth={1.75} />
                                {entry.evidence_count}
                              </span>
                            )}
                          </p>
                        </div>
                        <p className="text-sm font-medium text-ink tabular-nums">{formatScore(entry.score)}</p>
                        {canAttach ? (
                          <EvidenceAttach
                            startAction={startEvidenceUpload.bind(null, entry.entry_id)}
                            finishAction={finishEvidenceUpload}
                            hasFiles={entry.evidence_count > 0}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function RoundPublications({ work, round }: { work: LecturerWork; round: WorkRound }) {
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
              <p
                className={`text-xs font-medium whitespace-nowrap ${open ? 'font-medium text-brand' : 'text-ink-muted'}`}
              >
                {open ? 'ยังไม่ได้ผูก' : 'ผูกกับรายการแล้ว'}
              </p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
