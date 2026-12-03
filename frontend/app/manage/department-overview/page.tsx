import type { Metadata } from 'next';
import Link from 'next/link';

import { EmptyNote, Notice, PageHeader, Stat, StatusBadge, Table, Tabs, Td, withQuery, intParam } from '@/components/manage/ui';
import { isExecutive, signsForDepartment } from '@/lib/auth/permissions';
import { MAX_PAGE, getRoundReport, listDepartments, listLecturers, listRounds, settle } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatNumber } from '@/lib/backend/labels';
import { categoryColor } from '@/lib/round-summary';
import type { EvaluationRound, RoundReport, RoundReportRow } from '@/types/backend';

const TITLE = 'ภาพรวมสาขา';
const PATH = '/manage/department-overview';

export const metadata: Metadata = { title: TITLE };

/**
 * The department head's view of a round (#406): who carries how much work, from which categories,
 * how much was cut by caps, and who is below the minimum or has no sheet yet.
 */

function roundName(round: EvaluationRound): string {
  return round.semester ? `${round.academic_year}/${round.semester}` : `ปี ${round.academic_year}`;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const score = (value: number) => formatNumber(Math.round(value * 10) / 10);

export default async function DepartmentOverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const me = await getCurrentUser();
  if (!me || !(isExecutive(me) || signsForDepartment(me))) {
    return (
      <div>
        <PageHeader title={TITLE} />
        <Notice tone="error">หน้านี้สำหรับหัวหน้าสาขา กรรมการสาขา และผู้ดูแลระบบ</Notice>
      </div>
    );
  }

  const [rounds, departments] = await Promise.all([listRounds(), listDepartments(true)]);
  const sortedRounds = rounds.items.toSorted(
    (a, b) => b.academic_year - a.academic_year || (b.semester ?? 0) - (a.semester ?? 0) || b.id - a.id
  );
  const roundIndex = Math.max(0, sortedRounds.findIndex((r) => r.id === intParam(query.round_id)));
  const round = sortedRounds[roundIndex];
  const previous = sortedRounds[roundIndex + 1];
  const departmentId =
    intParam(query.department_id) ?? me.lecturer.department_id ?? departments.items[0]?.id ?? undefined;
  const department = departments.items.find((d) => d.id === departmentId);

  if (!round) {
    return (
      <div>
        <PageHeader title={TITLE} />
        <EmptyNote>ยังไม่มีรอบประเมิน</EmptyNote>
      </div>
    );
  }

  const [report, previousReport, lecturers] = await Promise.all([
    settle(getRoundReport(round.id, departmentId)),
    previous ? settle(getRoundReport(previous.id, departmentId)) : Promise.resolve({ data: null, error: null }),
    listLecturers({ department_id: departmentId, is_active: true, limit: MAX_PAGE }),
  ]);
  const tabs = sortedRounds.map((r) => ({
    href: withQuery(PATH, { round_id: r.id, department_id: departmentId }),
    label: roundName(r),
  }));
  const current = withQuery(PATH, { round_id: round.id, department_id: departmentId });

  return (
    <div className="space-y-8">
      <PageHeader
        title={TITLE}
        description={`ภาระงานของอาจารย์${department ? `สาขา${department.name_th}` : ''} ในรอบ ${round.name_th} คะแนนเป็นคะแนนหลังตัดเพดาน ตรงกับในใบภาระงาน ใบที่ยังไม่ส่งยังเปลี่ยนได้`}
      />
      {departments.items.length > 1 && isExecutive(me) ? (
        <form role="search" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="round_id" value={round.id} />
          <label className="text-sm text-ink-muted">
            สาขา{' '}
            <select name="department_id" defaultValue={departmentId} className="ml-1 rounded-md border border-line px-2 py-1.5 text-sm text-ink">
              {departments.items.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name_th}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded-md border border-line px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-alt">
            ดู
          </button>
        </form>
      ) : null}
      <Tabs items={tabs} current={current} />

      {report.error || !report.data ? (
        <Notice tone="error">โหลดรายงานของรอบนี้ไม่สำเร็จ: {report.error}</Notice>
      ) : (
        <Overview
          report={report.data}
          previous={previousReport.data}
          lecturers={lecturers.items.map((l) => ({ id: l.lecturer_id, name: l.name_th }))}
        />
      )}
    </div>
  );
}

function Overview({
  report,
  previous,
  lecturers,
}: {
  report: RoundReport;
  previous: RoundReport | null;
  lecturers: { id: string; name: string }[];
}) {
  const rows = report.rows;
  const withSheet = new Set(rows.map((row) => row.lecturer_id));
  const noSheet = lecturers.filter((l) => !withSheet.has(l.id));
  const previousTotal = new Map((previous?.rows ?? []).map((row) => [row.lecturer_id, row.capped_total]));
  const categories = rows[0]?.categories ?? [];
  const middle = median(rows.map((row) => row.capped_total));
  const belowMinimum = rows.filter((row) => !row.meets_min_required).length;

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Stat label="มีใบภาระงาน" value={`${rows.length} / ${rows.length + noSheet.length}`} hint="คนในสาขา" />
        <Stat
          label={`ผ่านขั้นต่ำ ${formatNumber(report.min_required)}`}
          value={report.summary.meeting_min_required}
          hint={belowMinimum ? `ยังไม่ถึง ${belowMinimum} คน` : 'ครบทุกใบ'}
        />
        <Stat label="คะแนนกลางของสาขา" value={middle === null ? '–' : score(middle)} hint="ค่ามัธยฐาน หลังตัดเพดาน" />
        <Stat label="ยังไม่มีใบ" value={noSheet.length} hint={noSheet.length ? 'ยังไม่เริ่มกรอก' : 'ทุกคนเริ่มแล้ว'} />
      </div>

      {rows.length === 0 ? (
        <EmptyNote>ยังไม่มีใบภาระงานในรอบนี้</EmptyNote>
      ) : (
        <>
          <ScoreBars rows={rows} minRequired={report.min_required} />
          <section>
            <h2 className="mb-3 text-base font-semibold text-ink">รายคน</h2>
            <Table
              head={[
                'อาจารย์',
                'สถานะ',
                ...categories.map((c) => `หมวด ${c.code}`),
                'รวม',
                'ตัดโดยเพดาน',
                'หน่วยกิตสอน',
                previous ? `เทียบ ${roundName(previous.round)}` : 'เทียบรอบก่อน',
                'ต้องดู',
              ]}
            >
              {rows
                .toSorted((a, b) => a.name_th.localeCompare(b.name_th, 'th'))
                .map((row) => (
                  <PersonRow
                    key={row.submission_id}
                    row={row}
                    categoryCodes={categories.map((c) => c.code)}
                    before={previousTotal.get(row.lecturer_id)}
                    minTeachingCredits={report.min_teaching_credits}
                    minRequired={report.min_required}
                  />
                ))}
            </Table>
          </section>
        </>
      )}

      {noSheet.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer text-base font-semibold text-ink">
            ยังไม่มีใบภาระงาน {noSheet.length} คน
          </summary>
          <p className="mt-3 text-sm leading-7 text-ink-muted">
            {noSheet
              .toSorted((a, b) => a.name.localeCompare(b.name, 'th'))
              .map((lecturer) => lecturer.name)
              .join(' · ')}
          </p>
        </details>
      ) : null}
    </div>
  );
}

function PersonRow({
  row,
  categoryCodes,
  before,
  minTeachingCredits,
  minRequired,
}: {
  row: RoundReportRow;
  categoryCodes: string[];
  before: number | undefined;
  minTeachingCredits: number;
  minRequired: number;
}) {
  const byCode = new Map((row.categories ?? []).map((c) => [c.code, c]));
  const cut = row.raw_total - row.capped_total;
  const change = before === undefined ? null : row.capped_total - before;
  const flags = [
    row.meets_min_required ? null : `ต่ำกว่าขั้นต่ำ ${formatNumber(minRequired)}`,
    row.meets_min_teaching_credits ? null : `หน่วยกิตสอนไม่ถึง ${formatNumber(minTeachingCredits)}`,
  ].filter(Boolean);
  return (
    <tr>
      <Td>
        <Link href={`/manage/submissions/${row.submission_id}`} className="font-medium text-ink hover:text-brand">
          {row.name_th}
        </Link>
      </Td>
      <Td>
        <StatusBadge status={row.status} />
      </Td>
      {categoryCodes.map((code) => (
        <Td key={code} className="text-right tabular-nums">
          {score(byCode.get(code)?.capped_score ?? 0)}
        </Td>
      ))}
      <Td className="text-right font-semibold tabular-nums">{score(row.capped_total)}</Td>
      <Td className="text-right tabular-nums text-ink-muted">{cut > 0.05 ? score(cut) : '–'}</Td>
      <Td className="text-right tabular-nums">{formatNumber(row.teaching_credits)}</Td>
      <Td className="text-right tabular-nums">
        {change === null ? '–' : `${change > 0 ? '+' : ''}${score(change)}`}
      </Td>
      <Td>{flags.length ? <span className="text-brand">{flags.join(' · ')}</span> : null}</Td>
    </tr>
  );
}

/** One bar per lecturer, longest first, split by category; the minimum is a line across */
function ScoreBars({ rows, minRequired }: { rows: RoundReportRow[]; minRequired: number }) {
  const scale = Math.max(minRequired * 1.25, ...rows.map((row) => row.raw_total));
  const pct = (value: number) => `${(value / scale) * 100}%`;
  const codes = new Map<string, string>();
  for (const row of rows) for (const c of row.categories ?? []) codes.set(c.code, c.name_th);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="text-base font-semibold text-ink">คะแนนรายคน แยกตามหมวด</h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          {[...codes].map(([code, name]) => (
            <li key={code} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm" style={{ background: categoryColor(code) }} />
              {name}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-4 rounded-sm border border-dashed border-ink-muted/60" />
            ส่วนที่ถูกตัดโดยเพดาน
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-px bg-brand" />
            ขั้นต่ำ {formatNumber(minRequired)}
          </li>
        </ul>
      </div>
      <ol className="space-y-1.5">
        {rows
          .toSorted((a, b) => b.capped_total - a.capped_total)
          .map((row) => {
            const cut = Math.max(0, row.raw_total - row.capped_total);
            const parts = (row.categories ?? []).filter((c) => c.capped_score > 0);
            const description = [
              ...parts.map((c) => `${c.name_th} ${score(c.capped_score)}`),
              cut > 0.05 ? `ถูกตัด ${score(cut)}` : null,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <li key={row.submission_id} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4rem] items-center gap-3 text-sm">
                <Link
                  href={`/manage/submissions/${row.submission_id}`}
                  className="truncate text-ink hover:text-brand"
                  title={row.name_th}
                >
                  {row.name_th}
                </Link>
                <div className="relative h-5" role="img" aria-label={`${row.name_th}: ${score(row.capped_total)} คะแนน (${description || 'ยังไม่มีรายการ'})`}>
                  <div className="absolute inset-y-0 left-0 flex" style={{ width: pct(row.capped_total + cut) }}>
                    {parts.map((c) => (
                      <span
                        key={c.code}
                        className="h-full first:rounded-l-sm"
                        style={{ width: `${(c.capped_score / (row.capped_total + cut)) * 100}%`, background: categoryColor(c.code) }}
                      />
                    ))}
                    {cut > 0.05 ? (
                      <span
                        className="h-full rounded-r-sm border border-dashed border-ink-muted/60"
                        style={{ width: `${(cut / (row.capped_total + cut)) * 100}%` }}
                      />
                    ) : null}
                  </div>
                  <span aria-hidden className="absolute -inset-y-0.5 w-px bg-brand" style={{ left: pct(minRequired) }} />
                </div>
                <span className={`text-right tabular-nums ${row.meets_min_required ? 'text-ink' : 'font-semibold text-brand'}`}>
                  {score(row.capped_total)}
                </span>
              </li>
            );
          })}
      </ol>
    </section>
  );
}
