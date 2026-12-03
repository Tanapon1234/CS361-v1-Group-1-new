import type { Metadata } from 'next';
import { FileSpreadsheet } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';

import {
  EmptyNote,
  Field,
  Notice,
  PageHeader,
  Section,
  Table,
  Td,
  inputClass,
  intParam,
  linkClass,
  param,
  secondaryButtonClass,
  withQuery,
} from '@/components/manage/ui';
import { YearTotals } from '@/components/manage/year-totals';
import { isAdmin, isExecutive, signsForDepartment, viewsAll } from '@/lib/auth/permissions';
import {
  getDepartmentReport,
  listDepartments,
  listLecturers,
  listRounds,
  listRubricCategories,
  listRubricVersions,
  MAX_PAGE,
  settle,
} from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatScore } from '@/lib/backend/labels';
import { fromDepartmentReport, missingByLecturer, yearTotals } from '@/lib/department-totals';
import type { DepartmentReport, RubricCategory } from '@/types/backend';

export const metadata: Metadata = { title: 'รายงานสาขา' };

/** Category codes and names from the newest rubric version (codes stay the same across versions) */
async function categoryOptions(): Promise<RubricCategory[]> {
  const versions = await listRubricVersions();
  const newest = versions.items.reduce<number | null>(
    (id, version) => (id === null || version.id > id ? version.id : id),
    null
  );
  return newest === null ? [] : (await listRubricCategories(newest)).items;
}

export default async function DepartmentReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const departmentId = Number.parseInt(id, 10);
  if (!Number.isFinite(departmentId)) notFound();

  const me = await getCurrentUser();
  // Precise cross-department scoping (staff/reviewer see only their own department, a
  // dept_chair/committee only theirs) is re-checked by the backend; this is just a gate
  // against lecturers who have no use for this page at all.
  if (!viewsAll(me) && !signsForDepartment(me)) redirect('/manage/departments');

  const query = await searchParams;
  const yearFrom = intParam(query.year_from);
  const yearTo = intParam(query.year_to);
  const categoryCode = param(query.category) || undefined;
  const lecturerId = param(query.lecturer) || undefined;

  const [departments, rounds, categories, lecturers] = await Promise.all([
    listDepartments(),
    listRounds(),
    categoryOptions(),
    listLecturers({ department_id: departmentId, is_active: true, limit: MAX_PAGE }),
  ]);
  const department = departments.items.find((item) => item.id === departmentId);
  if (!department) notFound();

  const years = [...new Set(rounds.items.map((round) => round.academic_year))].sort((a, b) => b - a);

  const report =
    yearFrom && yearTo
      ? await settle(
          getDepartmentReport(departmentId, {
            academic_year_from: yearFrom,
            academic_year_to: yearTo,
            category_code: categoryCode,
            lecturer_id: lecturerId,
          })
        )
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`รายงานสาขา: ${department.name_th}`}
        back={
          isAdmin(me)
            ? { href: '/manage/departments', label: 'สาขาวิชา' }
            : isExecutive(me) || signsForDepartment(me)
              ? { href: '/manage/department-overview', label: 'ภาพรวมสาขา' }
              : undefined
        }
        description="สรุปคะแนนภาระงานของอาจารย์ในสาขา แยกตามปีการศึกษาและหมวดงาน"
      />

      <Section title="เลือกช่วงปีการศึกษา และกรอง">
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_1.5fr_1.5fr_auto] sm:items-end">
          <Field label="ปีการศึกษา (จาก)">
            <select name="year_from" defaultValue={yearFrom ?? ''} required className={inputClass}>
              <option value="" disabled>
                เลือกปี
              </option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </Field>
          <Field label="ถึง">
            <select name="year_to" defaultValue={yearTo ?? ''} required className={inputClass}>
              <option value="" disabled>
                เลือกปี
              </option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </Field>
          <Field label="หมวดงาน">
            <select name="category" defaultValue={categoryCode ?? ''} className={inputClass}>
              <option value="">ทุกหมวด</option>
              {categories.map((option) => (
                <option key={option.id} value={option.code}>
                  {option.code}. {option.name_th}
                </option>
              ))}
            </select>
          </Field>
          <Field label="อาจารย์">
            <select name="lecturer" defaultValue={lecturerId ?? ''} className={inputClass}>
              <option value="">ทุกคนในสาขา</option>
              {lecturers.items.map((lecturer) => (
                <option key={lecturer.lecturer_id} value={lecturer.lecturer_id}>
                  {lecturer.name_th}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className={secondaryButtonClass}>
            ดูรายงาน
          </button>
        </form>
      </Section>

      {!report ? (
        <EmptyNote>เลือกช่วงปีการศึกษาก่อน แล้วกดดูรายงาน</EmptyNote>
      ) : report.data ? (
        <ReportResult report={report.data} departmentId={departmentId} />
      ) : (
        <Notice tone="error">{report.error}</Notice>
      )}
    </div>
  );
}

function ReportResult({ report, departmentId }: { report: DepartmentReport; departmentId: number }) {
  const { categories, rows } = fromDepartmentReport(report);
  const allYears = Array.from(
    { length: report.academic_year_to - report.academic_year_from + 1 },
    (_, index) => report.academic_year_to - index
  );
  const people = rows.toSorted((a, b) => a.name.localeCompare(b.name, 'th') || b.year - a.year);
  const missing = missingByLecturer(report.missing);
  const noYear = missing.filter((person) => person.years.length === allYears.length);
  const someYears = missing.filter((person) => person.years.length < allYears.length);
  const when =
    report.academic_year_from === report.academic_year_to
      ? `ปีการศึกษา ${report.academic_year_from}`
      : `ปีการศึกษา ${report.academic_year_from}-${report.academic_year_to}`;
  const query = {
    academic_year_from: report.academic_year_from,
    academic_year_to: report.academic_year_to,
    category_code: report.category_code,
    lecturer_id: report.lecturer_id,
  };

  return (
    <>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
        <span>{when}</span>
        <a
          href={withQuery(`/manage/departments/${departmentId}/report/xlsx`, query)}
          download
          className={`${linkClass} inline-flex items-center gap-1.5`}
        >
          <FileSpreadsheet aria-hidden size={16} strokeWidth={1.75} />
          ดาวน์โหลด Excel
        </a>
        <a href={withQuery(`/manage/departments/${departmentId}/report/csv`, query)} className={linkClass}>
          ดาวน์โหลด CSV
        </a>
      </p>

      <YearTotals
        years={yearTotals(rows, categories, allYears)}
        categories={categories}
        basis="เฉพาะใบที่ส่งแล้ว (คะแนนที่บันทึกไว้ตอนส่ง) คะแนนหลังตัดเพดาน แต่ละปีเท่ากับผลรวมของแถวปีนั้นในตารางรายคนด้านล่าง"
      />

      <section aria-labelledby="per-person" className="space-y-3">
        <h2 id="per-person" className="text-base font-semibold text-ink">
          รายคน
        </h2>
        {people.length === 0 ? (
          <EmptyNote>ไม่พบข้อมูลในช่วงปีนี้</EmptyNote>
        ) : (
          <Table head={['อาจารย์', 'ปีการศึกษา', ...categories.map((c) => `หมวด ${c.code}`), 'รวม']}>
            {people.map((row, index) => (
              <tr key={`${row.lecturerId}-${row.year}`}>
                <Td className="whitespace-nowrap font-medium text-ink">
                  {index > 0 && people[index - 1].lecturerId === row.lecturerId ? null : row.name}
                </Td>
                <Td>{row.year}</Td>
                {categories.map((c) => (
                  <Td key={c.code} className="text-right">
                    {formatScore(row.scores[c.code] ?? 0)}
                  </Td>
                ))}
                <Td className="text-right font-semibold text-ink">{formatScore(row.total)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {missing.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer text-base font-semibold text-ink">
            ยังไม่มีข้อมูล {missing.length} คน
          </summary>
          <div className="mt-3 space-y-3 text-sm leading-7">
            {noYear.length ? (
              <p>
                <span className="font-medium text-ink">ไม่มีข้อมูลเลยใน{when} ({noYear.length} คน):</span>{' '}
                <span className="text-ink-muted">{noYear.map((person) => person.name).join(' · ')}</span>
              </p>
            ) : null}
            {someYears.length ? (
              <ul className="divide-y divide-line-soft border-y border-line-soft">
                {someYears.map((person) => (
                  <li key={person.name} className="flex flex-wrap justify-between gap-x-4 py-2">
                    <span className="text-ink">{person.name}</span>
                    <span className="tabular-nums text-ink-muted">ไม่มีข้อมูลปี {person.years.join(', ')}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </details>
      ) : null}
    </>
  );
}

