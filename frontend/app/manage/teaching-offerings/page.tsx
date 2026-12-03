import { CalendarClock, Download, MapPin, Plus, Upload } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import {
  confirmTeachingOffering,
  createTeachingOffering,
  deleteTeachingOffering,
  importDepartmentOfferings,
  importTeachingOfferings,
  updateTeachingOffering,
} from '@/app/manage/actions/teaching';
import { ActionForm } from '@/components/manage/action-form';
import { CsvImport } from '@/components/manage/csv-import';
import { FormDialog } from '@/components/manage/form-dialog';
import { OfferingFields } from '@/components/manage/offering-fields';
import { Timetable } from '@/components/manage/timetable';
import {
  EmptyNote,
  Field,
  Notice,
  PageHeader,
  Section,
  Tabs,
  buttonClass,
  inputClass,
  linkClass,
  param,
  secondaryButtonClass,
  withQuery,
} from '@/components/manage/ui';
import { hasRole, isAdmin, isLecturerOnly, isStaffOnly } from '@/lib/auth/permissions';
import {
  getLecturer,
  listDepartments,
  listLecturers,
  listRounds,
  listTeachingOfferings,
  MAX_PAGE,
  settle,
} from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { TERM_LABEL, formatNumber } from '@/lib/backend/labels';
import { WEEKDAYS, colourOf, pickTerm, termGroups, timetableOf, weeklyHours, type TermGroup } from '@/lib/timetable';
import type { TeachingOffering } from '@/types/backend';

export const metadata: Metadata = { title: 'รายวิชาที่ฉันสอน' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = '/manage/teaching-offerings';

/** "1/2572", "ฤดูร้อน/2572", "2572 ไม่ระบุภาค" */
function termTab(group: Pick<TermGroup, 'year' | 'term'>): string {
  if (group.term === null) return `${group.year} ไม่ระบุภาค`;
  return `${group.term === 3 ? 'ฤดูร้อน' : group.term}/${group.year}`;
}

function termTitle(group: Pick<TermGroup, 'year' | 'term'>): string {
  const term = group.term === null ? 'ไม่ระบุภาคเรียน' : (TERM_LABEL[group.term] ?? `ภาคเรียน ${group.term}`);
  return `${term} ปีการศึกษา ${group.year}`;
}

export default async function TeachingOfferingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const me = await getCurrentUser();
  if (!me) {
    return (
      <Notice tone="error">
        ยังไม่ได้เลือกผู้ใช้งาน{' '}
        <Link href="/manage/switch-user" className={linkClass}>
          เลือกผู้ใช้
        </Link>
      </Notice>
    );
  }

  const ownId = me.lecturer.lecturer_id;
  // A plain lecturer sees their own; staff, executive and admin may look at another lecturer
  const picked = typeof params.lecturer === 'string' && UUID.test(params.lecturer) ? params.lecturer : null;
  // Staff teach nothing themselves: they pick a lecturer of their own department, the first by default
  const staff = isStaffOnly(me);
  const staffLecturers = staff
    ? (
        await listLecturers({ department_id: me.lecturer.department_id ?? undefined, is_active: true, limit: MAX_PAGE })
      ).items.filter((lecturer) => lecturer.lecturer_id !== ownId)
    : null;
  const lecturerId = isLecturerOnly(me) ? ownId : (picked ?? staffLecturers?.[0]?.lecturer_id ?? ownId);
  const isOwner = lecturerId === ownId;

  const [owner, lecturers, rounds, result] = await Promise.all([
    isOwner ? Promise.resolve(me.lecturer) : getLecturer(lecturerId),
    staffLecturers
      ? Promise.resolve({ items: staffLecturers })
      : isLecturerOnly(me)
        ? Promise.resolve(null)
        : listLecturers({ limit: MAX_PAGE }),
    listRounds(),
    settle(listTeachingOfferings(lecturerId)),
  ]);

  // Backend rule: the owner, an admin, or staff of the lecturer's department may change them
  const canChange =
    isOwner || isAdmin(me) || (hasRole(me, 'staff') && owner?.department_id === me.lecturer.department_id);
  const groups = termGroups(result.data?.items ?? []);
  const current = pickTerm(groups, param(params.term));
  const latestYear = Math.max(0, ...rounds.items.map((round) => round.academic_year)) || undefined;
  const lecturerQuery = !isOwner ? lecturerId : undefined;

  // Terms with courses someone else added for the owner, waiting for the owner's confirmation
  const waiting = isOwner
    ? groups
        .map((group) => ({ group, count: group.items.filter((offering) => !offering.confirmed_by_owner).length }))
        .filter((row) => row.count > 0)
    : [];
  // Who entered a course for the lecturer (staff), by name
  const enteredByIds = [
    ...new Set((result.data?.items ?? []).map((o) => o.entered_by).filter((id) => id && id !== lecturerId)),
  ];
  const enteredByName = new Map(
    (await Promise.all(enteredByIds.map((id) => getLecturer(id).catch(() => null))))
      .filter((person) => person !== null)
      .map((person) => [person.lecturer_id, person.name_th]),
  );
  // Staff import and export the whole department in one file: every lecturer's courses, for the preview
  const [departments, departmentOfferings] = staffLecturers
    ? await Promise.all([
        listDepartments(),
        Promise.all(staffLecturers.map((l) => listTeachingOfferings(l.lecturer_id).catch(() => null))),
      ])
    : [null, null];
  const department = staffLecturers
    ? {
        id: String(me.lecturer.department_id),
        name: departments?.items.find((d) => d.id === me.lecturer.department_id)?.name_th ?? 'สาขา',
        kind: 'department' as const,
      }
    : null;
  const week = current ? timetableOf(current.items) : null;
  const untimed = current ? current.items.filter((offering) => offering.schedule.length === 0).length : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isOwner ? 'รายวิชาที่ฉันสอน' : `รายวิชาที่สอน: ${owner?.name_th ?? 'อาจารย์'}`}
        description="วิชาที่สอนในแต่ละภาคเรียน ใส่วันเวลาแล้วจะขึ้นในตารางสอน และเลือกใช้ในรายการของใบภาระงานได้"
        actions={
          <>
            {/* Staff import and export from the department row below, one file for any number of lecturers */}
            {staff ? null : (
              <a
                href={withQuery(`${PATH}/export`, { lecturer: lecturerQuery })}
                download
                className={secondaryButtonClass}
              >
                <Download aria-hidden size={16} strokeWidth={1.75} />
                Export
              </a>
            )}
            {canChange && !staff ? (
              <FormDialog
                triggerLabel={
                  <>
                    <Upload aria-hidden size={16} strokeWidth={1.75} />
                    Import
                  </>
                }
                triggerClassName={secondaryButtonClass}
                title="นำเข้ารายวิชาจาก CSV"
                subtitle={
                  isOwner
                    ? 'ดูตัวอย่างทุกแถวก่อน แล้วค่อยยืนยัน'
                    : `กรอกแทน ${owner?.name_th ?? 'อาจารย์'} ต้องให้อาจารย์ยืนยันก่อนใช้ในใบภาระงาน`
                }
              >
                <CsvImport
                  noun="รายวิชา"
                  columns="ปีการศึกษา, ภาคเรียน (1, 2, 3 = ฤดูร้อน), รหัสวิชา, ตอนเรียน, ชื่อวิชา, จำนวนนักศึกษา, หน่วยกิตสอน, ตารางเวลา (เช่น จ. 09:30-12:30 SC3006; พ. 13:30-15:00)"
                  templateHref={withQuery(`${PATH}/export`, { lecturer: lecturerQuery, template: '1' })}
                  owner={{ id: lecturerId, name: owner?.name_th ?? 'อาจารย์' }}
                  source={{
                    kind: 'offerings',
                    existing: result.data?.items ?? [],
                    action: importTeachingOfferings.bind(null, lecturerId),
                  }}
                />
              </FormDialog>
            ) : null}
            {canChange ? (
              <FormDialog
                triggerLabel={
                  <>
                    <Plus aria-hidden size={16} strokeWidth={2} />
                    เพิ่มรายวิชา
                  </>
                }
                triggerClassName={buttonClass}
                title="เพิ่มรายวิชา"
                subtitle={isOwner ? undefined : `กรอกแทน ${owner?.name_th ?? 'อาจารย์'} ต้องให้อาจารย์ยืนยันก่อนใช้ในใบภาระงาน`}
              >
                <ActionForm
                  action={createTeachingOffering.bind(null, lecturerId)}
                  submitLabel="เพิ่มรายวิชา"
                  resetOnSuccess
                >
                  <OfferingFields defaultYear={current?.year ?? latestYear} defaultTerm={current?.term ?? undefined} />
                </ActionForm>
              </FormDialog>
            ) : null}
          </>
        }
      />

      {waiting.length > 0 ? (
        <p className="text-sm text-ink" role="status">
          <span className="font-medium text-brand">
            มีรายวิชาที่เจ้าหน้าที่เพิ่มให้ รอคุณยืนยัน {waiting.reduce((sum, row) => sum + row.count, 0)} วิชา
          </span>{' '}
          ใน{' '}
          {waiting.map((row, index) => (
            <span key={row.group.key}>
              {index > 0 ? ', ' : ''}
              <Link href={withQuery(PATH, { term: row.group.key })} className={linkClass}>
                {termTab(row.group)} ({row.count})
              </Link>
            </span>
          ))}{' '}
          ตรวจแล้วกด ยืนยัน ที่วิชานั้น
        </p>
      ) : null}

      {staffLecturers && department && departmentOfferings ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-4 text-sm">
          <span className="text-ink-muted">ทั้งสาขา ({staffLecturers.length} คน)</span>
          <a href={`${PATH}/export?department=1`} download className={secondaryButtonClass}>
            <Download aria-hidden size={16} strokeWidth={1.75} />
            Export ทั้งสาขา
          </a>
          <FormDialog
            triggerLabel={
              <>
                <Upload aria-hidden size={16} strokeWidth={1.75} />
                Import ทั้งสาขา
              </>
            }
            triggerClassName={secondaryButtonClass}
            title="นำเข้ารายวิชาของอาจารย์หลายคน"
            subtitle="แต่ละแถวระบุอาจารย์ด้วยอีเมล อาจารย์ต้องยืนยันก่อนใช้ในใบภาระงาน"
          >
            <CsvImport
              noun="รายวิชา"
              columns="อีเมลอาจารย์ (หรือชื่ออาจารย์), ปีการศึกษา, ภาคเรียน (1, 2, 3 = ฤดูร้อน), รหัสวิชา, ตอนเรียน, ชื่อวิชา, จำนวนนักศึกษา, หน่วยกิตสอน, ตารางเวลา"
              templateHref={`${PATH}/export?department=1&template=1`}
              owner={department}
              source={{
                kind: 'department',
                lecturers: staffLecturers,
                existing: departmentOfferings.flatMap((page) => page?.items ?? []),
                action: importDepartmentOfferings,
              }}
            />
          </FormDialog>
        </div>
      ) : null}

      {lecturers ? (
        <form className="flex flex-wrap items-end gap-2">
          <Field label="ดูของอาจารย์" className="min-w-52 flex-1 sm:max-w-sm">
            <select name="lecturer" defaultValue={lecturerId} className={inputClass}>
              {lecturers.items.map((lecturer) => (
                <option key={lecturer.lecturer_id} value={lecturer.lecturer_id}>
                  {lecturer.name_th}
                  {lecturer.lecturer_id === ownId ? ' (ฉัน)' : ''}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className={secondaryButtonClass}>
            ดู
          </button>
        </form>
      ) : null}

      {result.error ? <Notice tone="error">{result.error}</Notice> : null}
      {!canChange ? <Notice>ดูได้อย่างเดียว แก้ไขได้เฉพาะเจ้าของ เจ้าหน้าที่สาขาเดียวกัน หรือแอดมิน</Notice> : null}

      {!current && !result.error ? (
        <Section title="ตารางสอน">
          <EmptyNote>ยังไม่มีรายวิชา กด &ldquo;เพิ่มรายวิชา&rdquo; เพื่อเริ่ม</EmptyNote>
        </Section>
      ) : null}

      {current && week ? (
        <>
          <div>
            {groups.length > 1 ? (
              <Tabs
                current={withQuery(PATH, { lecturer: lecturerQuery, term: current.key })}
                items={groups.map((group) => ({
                  href: withQuery(PATH, { lecturer: lecturerQuery, term: group.key }),
                  label: termTab(group),
                  badge: {
                    count: group.items.filter((offering) => !offering.confirmed_by_owner).length,
                    label: 'รอยืนยัน',
                  },
                }))}
              />
            ) : null}
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-lg font-semibold text-ink">ตารางสอน {termTitle(current)}</h2>
              <p className="text-sm text-ink-muted tabular-nums">
                {current.items.length} วิชา ·{' '}
                {formatNumber(current.items.reduce((sum, o) => sum + weeklyHours(o.schedule), 0))} ชม./สัปดาห์
              </p>
            </div>
            <Timetable
              week={week}
              empty={
                untimed === current.items.length
                  ? 'ยังไม่มีวิชาไหนใส่วันเวลาเรียน กด "แก้ไข" ที่วิชาด้านล่างเพื่อใส่'
                  : untimed > 0
                    ? `อีก ${untimed} วิชายังไม่มีวันเวลาเรียน จึงไม่ขึ้นในตาราง`
                    : undefined
              }
            />
          </div>

          <ul className="grid gap-3 lg:grid-cols-2">
            {current.items.map((offering, index) => (
              <CourseCard
                key={offering.id}
                offering={offering}
                colour={colourOf(index)}
                canChange={canChange}
                canConfirm={isOwner && !offering.confirmed_by_owner}
                enteredBy={
                  offering.entered_by !== offering.lecturer_id
                    ? (enteredByName.get(offering.entered_by) ?? 'เจ้าหน้าที่')
                    : null
                }
              />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function CourseCard({
  offering,
  colour,
  canChange,
  canConfirm,
  enteredBy,
}: {
  offering: TeachingOffering;
  colour: string;
  canChange: boolean;
  canConfirm: boolean;
  /** Who added the course for the lecturer, when that was someone else */
  enteredBy: string | null;
}) {
  const hours = weeklyHours(offering.schedule);
  const facts = [
    offering.student_count !== null && `นศ. ${offering.student_count} คน`,
    offering.credits !== null && `${formatNumber(offering.credits)} หน่วยกิต`,
    hours > 0 && `${formatNumber(hours)} ชม./สัปดาห์`,
  ].filter(Boolean);
  return (
    <li
      id={`course-${offering.id}`}
      className="flex scroll-mt-24 flex-col rounded-xl border border-line bg-surface p-4 target:border-ink/40 sm:p-5"
    >
      <div className="flex gap-3">
        <span aria-hidden style={{ backgroundColor: colour }} className="w-1 shrink-0 self-stretch rounded-full" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-base font-semibold text-ink">{offering.course_code}</p>
            {offering.section_no ? (
              <p className="text-sm text-ink-muted tabular-nums">กลุ่ม {offering.section_no}</p>
            ) : null}
          </div>
          {offering.title ? <p className="mt-0.5 text-sm text-ink">{offering.title}</p> : null}
          {enteredBy ? <p className="mt-1 text-xs text-ink-muted">เพิ่มโดย {enteredBy}</p> : null}
          {!offering.confirmed_by_owner ? (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-amber-800">
              <span aria-hidden className="size-2 rounded-full bg-amber-500" />
              รอเจ้าของยืนยัน
            </p>
          ) : null}
        </div>
      </div>

      {offering.schedule.length > 0 ? (
        <ul className="mt-3 divide-y divide-line-soft border-t border-line-soft">
          {offering.schedule.map((slot) => (
            <li
              key={`${slot.weekday}-${slot.start}`}
              className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 py-2 text-sm sm:grid-cols-[5.5rem_7rem_minmax(0,1fr)]"
            >
              <span className="font-medium text-ink">{WEEKDAYS[slot.weekday]?.long}</span>
              <span className="text-ink tabular-nums">
                {slot.start}–{slot.end}
              </span>
              {slot.room ? (
                <span className="col-start-2 inline-flex min-w-0 items-center gap-1 text-ink-muted sm:col-start-3">
                  <MapPin aria-hidden size={14} strokeWidth={1.75} className="shrink-0" />
                  <span className="truncate">{slot.room}</span>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 border-t border-line-soft pt-3 text-sm text-ink-muted">
          <CalendarClock aria-hidden size={16} strokeWidth={1.75} />
          ยังไม่มีวันเวลาเรียน
        </p>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <p className="text-xs text-ink-muted tabular-nums">{facts.join(' · ') || 'ไม่มีรายละเอียดเพิ่ม'}</p>
        <div className="flex flex-wrap gap-2">
          {canConfirm ? (
            <ActionForm inline submitLabel="ยืนยันรายวิชานี้" action={confirmTeachingOffering.bind(null, offering.id)} />
          ) : null}
          {canChange ? (
            <FormDialog
              key={offering.updated_at}
              triggerLabel={offering.schedule.length > 0 ? 'แก้ไข' : 'ใส่วันเวลา'}
              triggerAriaLabel={`แก้ไข ${offering.course_code}`}
              triggerClassName={secondaryButtonClass}
              title={`แก้ไข ${offering.course_code}`}
              subtitle={offering.title ?? undefined}
            >
              <ActionForm action={updateTeachingOffering.bind(null, offering.id)} submitLabel="บันทึก">
                <OfferingFields offering={offering} />
              </ActionForm>
              <div className="mb-5 border-t border-line-soft pt-4">
                <ActionForm
                  inline
                  variant="danger"
                  submitLabel="ลบรายวิชานี้"
                  confirmText={`ลบ ${offering.course_code} ออกจากรายวิชาที่สอน?`}
                  action={deleteTeachingOffering.bind(null, offering.id)}
                />
              </div>
            </FormDialog>
          ) : null}
        </div>
      </div>
    </li>
  );
}
