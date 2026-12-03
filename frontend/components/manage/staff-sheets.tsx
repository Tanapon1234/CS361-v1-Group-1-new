import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import Link from 'next/link';

import { CheckAll } from '@/components/manage/check-all';
import {
  EmptyNote,
  StatusBadge,
  Tabs,
  Table,
  Td,
  buttonClass,
  inputClass,
  linkClass,
  secondaryButtonClass,
  withQuery,
} from '@/components/manage/ui';
import { MAX_PAGE, getRoundReport, listLecturers, listRounds, listSubmissions, settle } from '@/lib/backend/api';
import { SUBMISSION_STATUS_LABEL, formatDateTime, formatScore } from '@/lib/backend/labels';
import type { Me, SubmissionStatus } from '@/types/backend';

const SHEETS = '/manage/submissions';

/**
 * Department staff read the lecturers' sheets round by round: pick a year, then every lecturer of
 * their department with that round's sheet (or none yet), to open it or export it as CSV.
 */
/** What the list shows: everyone, only who has a sheet, who has none yet, or one status */
export type SheetFilter = '' | 'has' | 'none' | SubmissionStatus;

export async function StaffSheets({
  me,
  roundId,
  filter = '',
  path = SHEETS,
  includeSelf = false,
  profileLinks = false,
}: {
  me: Me;
  roundId: number | undefined;
  filter?: SheetFilter;
  /** The page the tabs and filter stay on */
  path?: string;
  /** The department head reads their own sheet here too; staff have none */
  includeSelf?: boolean;
  /** Names open the lecturer's profile */
  profileLinks?: boolean;
}) {
  const PATH = path;
  const rounds = (await listRounds()).items.toSorted((a, b) => b.academic_year - a.academic_year);
  const round = rounds.find((r) => r.id === roundId) ?? rounds[0];
  if (!round) return <EmptyNote>ยังไม่มีรอบประเมิน</EmptyNote>;

  const departmentId = me.lecturer.department_id ?? undefined;
  const [lecturers, sheets, report] = await Promise.all([
    listLecturers({ department_id: departmentId, is_active: true, limit: MAX_PAGE }),
    listSubmissions({ round_id: round.id, limit: MAX_PAGE }),
    settle(getRoundReport(round.id, departmentId)),
  ]);
  const sheetOf = new Map(sheets.items.map((sheet) => [sheet.lecturer_id, sheet]));
  // Category scores of each sheet, from the round report (drafts included, like the sheet's total)
  const categories = report.data?.rows[0]?.categories?.map((c) => ({ code: c.code, name: c.name_th })) ?? [];
  const scoresOf = new Map(
    (report.data?.rows ?? []).map((row) => [row.submission_id, new Map((row.categories ?? []).map((c) => [c.code, c.capped_score]))])
  );
  const people = lecturers.items.filter((lecturer) => includeSelf || lecturer.lecturer_id !== me.lecturer.lecturer_id);
  const filed = people.filter((lecturer) => sheetOf.has(lecturer.lecturer_id)).length;
  const shown = people.filter((lecturer) => {
    const sheet = sheetOf.get(lecturer.lecturer_id);
    if (filter === 'has') return !!sheet;
    if (filter === 'none') return !sheet;
    if (filter) return sheet?.status === filter;
    return true;
  });
  const exportable = shown.filter((lecturer) => sheetOf.has(lecturer.lecturer_id)).length;
  // The total row adds up exactly the sheets the list shows
  const listed = shown.flatMap((lecturer) => {
    const sheet = sheetOf.get(lecturer.lecturer_id);
    return sheet ? [sheet] : [];
  });
  const sumOf = (pick: (id: string) => number) => listed.reduce((total, sheet) => total + pick(sheet.id), 0);

  return (
    <div>
      <Tabs
        current={withQuery(PATH, { round_id: round.id })}
        items={rounds.map((r) => ({
          href: withQuery(PATH, { round_id: r.id }),
          label: `ปี ${r.academic_year}`,
        }))}
      />
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold text-ink">{round.name_th}</h2>
        <p className="text-sm text-ink-muted tabular-nums">
          มีใบ {filed} จาก {people.length} คน
        </p>
      </div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <form role="search" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="round_id" value={round.id} />
          <select name="filter" defaultValue={filter} aria-label="กรองตามสถานะ" className={`${inputClass} sm:w-56`}>
            <option value="">ทุกคน</option>
            <option value="has">มีใบแล้ว</option>
            <option value="none">ยังไม่มีใบ</option>
            {Object.entries(SUBMISSION_STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button type="submit" className={secondaryButtonClass}>
            กรอง
          </button>
        </form>
        {/* Ticked sheets go out as one CSV; every sheet in the list starts ticked */}
        <form id="bulk-export" action={`${SHEETS}/export`} method="get">
          <button type="submit" disabled={exportable === 0} className={buttonClass}>
            <Download aria-hidden size={16} strokeWidth={1.75} />
            Export ที่เลือก
          </button>
        </form>
      </div>
      {shown.length === 0 ? (
        <EmptyNote>{people.length === 0 ? 'ไม่มีอาจารย์ในสาขาของคุณ' : 'ไม่มีอาจารย์ตรงกับที่กรอง'}</EmptyNote>
      ) : (
        <Table
          head={[
            <CheckAll key="all" form="bulk-export" name="sheet" label="เลือกทุกใบ" />,
            'อาจารย์',
            'สถานะ',
            ...categories.map((c) => (
              <span key={c.code} title={c.name} className="whitespace-nowrap">
                หมวด {c.code}
              </span>
            )),
            'รวม',
            <span key="sent" className="whitespace-nowrap">
              ส่งเมื่อ
            </span>,
            '',
          ]}
          foot={
            listed.length ? (
              <tr>
                <Td />
                <Td>รวม {listed.length} ใบ</Td>
                <Td />
                {categories.map((c) => (
                  <Td key={c.code} className="text-right">
                    {formatScore(sumOf((id) => scoresOf.get(id)?.get(c.code) ?? 0))}
                  </Td>
                ))}
                <Td className="text-right">{formatScore(listed.reduce((total, sheet) => total + sheet.capped_total, 0))}</Td>
                <Td />
                <Td />
              </tr>
            ) : null
          }
        >
          {shown.map((lecturer) => {
            const sheet = sheetOf.get(lecturer.lecturer_id);
            return (
              <tr key={lecturer.lecturer_id}>
                <Td>
                  {sheet ? (
                    <input
                      type="checkbox"
                      form="bulk-export"
                      name="sheet"
                      value={sheet.id}
                      defaultChecked
                      aria-label={`เลือกใบของ ${lecturer.name_th}`}
                      className="h-4 w-4 accent-brand"
                    />
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap font-medium text-ink">
                  {profileLinks || sheet ? (
                    <Link
                      href={profileLinks ? `/manage/lecturers/${lecturer.lecturer_id}` : `${SHEETS}/${sheet?.id}`}
                      className="hover:text-brand hover:underline"
                    >
                      {lecturer.name_th}
                    </Link>
                  ) : (
                    lecturer.name_th
                  )}
                </Td>
                <Td>
                  {sheet ? <StatusBadge status={sheet.status} /> : <span className="text-ink-muted">ยังไม่มีใบ</span>}
                </Td>
                {categories.map((c) => (
                  <Td key={c.code} className="text-right">
                    {sheet ? formatScore(scoresOf.get(sheet.id)?.get(c.code) ?? 0) : '–'}
                  </Td>
                ))}
                <Td className="text-right font-medium text-ink">{sheet ? formatScore(sheet.capped_total) : '–'}</Td>
                <Td>{sheet ? formatDateTime(sheet.submitted_at) : '–'}</Td>
                <Td>
                  {sheet ? (
                    <span className="flex items-center gap-x-4 whitespace-nowrap">
                      <Link href={`${SHEETS}/${sheet.id}`} className={linkClass}>
                        เปิด
                      </Link>
                      <Link href={`${SHEETS}/${sheet.id}/print`} className={`${linkClass} inline-flex items-center gap-1`}>
                        <Printer aria-hidden size={14} strokeWidth={1.75} />
                        PDF
                      </Link>
                      <a
                        href={`${SHEETS}/${sheet.id}/export?format=xlsx`}
                        download
                        className={`${linkClass} inline-flex items-center gap-1`}
                      >
                        <FileSpreadsheet aria-hidden size={14} strokeWidth={1.75} />
                        Excel
                      </a>
                      <a
                        href={`${SHEETS}/${sheet.id}/export`}
                        download
                        className={`${linkClass} inline-flex items-center gap-1`}
                      >
                        <Download aria-hidden size={14} strokeWidth={1.75} />
                        CSV
                      </a>
                    </span>
                  ) : null}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
      {categories.length ? (
        <p className="mt-3 text-xs text-ink-muted">
          คะแนนหลังตัดเพดาน รวมใบร่างที่ยังเปลี่ยนได้ ·{' '}
          {categories.map((c) => `หมวด ${c.code} ${c.name}`).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}
