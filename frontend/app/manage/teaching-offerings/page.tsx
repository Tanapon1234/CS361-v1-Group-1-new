import type { Metadata } from 'next';
import Link from 'next/link';

import {
  confirmTeachingOffering,
  createTeachingOffering,
  deleteTeachingOffering,
  updateTeachingOffering,
} from '@/app/manage/actions/teaching';
import { ActionForm } from '@/components/manage/action-form';
import { OfferingFields } from '@/components/manage/offering-fields';
import {
  EmptyNote,
  Field,
  Notice,
  PageHeader,
  Section,
  inputClass,
  linkClass,
  secondaryButtonClass,
} from '@/components/manage/ui';
import { hasRole, isAdmin, isLecturerOnly } from '@/lib/auth/permissions';
import { getLecturer, listLecturers, listRounds, listTeachingOfferings, MAX_PAGE, settle } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { TERM_LABEL, formatNumber } from '@/lib/backend/labels';
import type { TeachingOffering } from '@/types/backend';

export const metadata: Metadata = { title: 'การเปิดสอน' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function termLabel(term: number | null): string {
  return term === null ? 'ไม่ระบุภาคเรียน' : (TERM_LABEL[term] ?? `ภาคเรียน ${term}`);
}

/** Newest year first; inside a year the terms in order, "no term" last */
function groupOf(offerings: TeachingOffering[]) {
  const groups = new Map<string, TeachingOffering[]>();
  const ordered = [...offerings].sort(
    (a, b) =>
      b.academic_year - a.academic_year ||
      (a.term ?? 9) - (b.term ?? 9) ||
      a.course_code.localeCompare(b.course_code)
  );
  for (const offering of ordered) {
    const key = `${offering.academic_year}|${offering.term ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), offering]);
  }
  return [...groups.entries()].map(([key, items]) => ({ key, year: items[0].academic_year, term: items[0].term, items }));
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
        ยังไม่ได้เลือกผู้ใช้งาน <Link href="/manage/switch-user" className={linkClass}>เลือกผู้ใช้</Link>
      </Notice>
    );
  }

  const ownId = me.lecturer.lecturer_id;
  // A plain lecturer sees their own; staff, executive and admin may look at another lecturer
  const picked = typeof params.lecturer === 'string' && UUID.test(params.lecturer) ? params.lecturer : null;
  const lecturerId = isLecturerOnly(me) ? ownId : (picked ?? ownId);
  const isOwner = lecturerId === ownId;

  const [owner, lecturers, rounds, result] = await Promise.all([
    isOwner ? Promise.resolve(me.lecturer) : getLecturer(lecturerId),
    isLecturerOnly(me) ? Promise.resolve(null) : listLecturers({ limit: MAX_PAGE }),
    listRounds(),
    settle(listTeachingOfferings(lecturerId)),
  ]);

  // Backend rule: the owner, an admin, or staff of the lecturer's department may change them
  const canChange =
    isOwner || isAdmin(me) || (hasRole(me, 'staff') && owner?.department_id === me.lecturer.department_id);
  const offerings = result.data?.items ?? [];
  const groups = groupOf(offerings);
  const latestYear = Math.max(0, ...rounds.items.map((round) => round.academic_year)) || undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isOwner ? 'การเปิดสอนของฉัน' : `การเปิดสอน: ${owner?.name_th ?? 'อาจารย์'}`}
        description="วิชาที่สอนในแต่ละภาคเรียน กรอกครั้งเดียวแล้วเลือกใช้ในรายการของใบภาระงานได้ วิชาเดียวกันที่สอนต่างภาคเรียนเป็นคนละรายการ"
      />

      {lecturers ? (
        <Section title="เลือกอาจารย์">
          <form className="flex flex-wrap items-end gap-2">
            <Field label="อาจารย์" className="min-w-52 flex-1">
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
        </Section>
      ) : null}

      {result.error ? <Notice tone="error">{result.error}</Notice> : null}

      {canChange ? (
        <Section title="เพิ่มการเปิดสอน">
          {!isOwner ? (
            <p className="mb-3 text-xs text-ink-muted">
              กรอกแทนอาจารย์ได้ รายการที่กรอกแทนต้องให้อาจารย์ยืนยันก่อน จึงนำไปใช้ในใบภาระงานได้
            </p>
          ) : null}
          <ActionForm action={createTeachingOffering.bind(null, lecturerId)} submitLabel="เพิ่มการเปิดสอน" resetOnSuccess>
            <OfferingFields defaultYear={latestYear} />
          </ActionForm>
        </Section>
      ) : (
        <Notice>ดูได้อย่างเดียว แก้ไขได้เฉพาะเจ้าของ เจ้าหน้าที่สาขาเดียวกัน หรือแอดมิน</Notice>
      )}

      {groups.length === 0 && !result.error ? (
        <Section title="รายการ">
          <EmptyNote>ยังไม่มีการเปิดสอน</EmptyNote>
        </Section>
      ) : null}

      {groups.map((group) => (
        <Section key={group.key} title={`ปีการศึกษา ${group.year} · ${termLabel(group.term)}`} description={`${group.items.length} รายการ`}>
          <ul className="space-y-3">
            {group.items.map((offering) => (
              <li key={offering.id} className="rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {offering.course_code}
                      {offering.section_no ? ` (${offering.section_no})` : ''}
                      {offering.title ? ` · ${offering.title}` : ''}
                    </p>
                    <p className="mt-1 text-sm text-ink-muted">
                      {[
                        offering.student_count !== null && `นศ. ${offering.student_count} คน`,
                        offering.credits !== null && `หน่วยกิตสอน ${formatNumber(offering.credits)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'ไม่มีรายละเอียดเพิ่ม'}
                    </p>
                  </div>
                  {!offering.confirmed_by_owner ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-amber-800">
                      <span aria-hidden className="h-2 w-2 rounded-full bg-amber-500" />
                      รอเจ้าของยืนยัน
                    </span>
                  ) : null}
                </div>

                {isOwner && !offering.confirmed_by_owner ? (
                  <div className="mt-3 border-t border-line-soft pt-3">
                    <ActionForm
                      inline
                      submitLabel="ยืนยันการเปิดสอนนี้"
                      action={confirmTeachingOffering.bind(null, offering.id)}
                    />
                  </div>
                ) : null}

                {canChange ? (
                  <details className="mt-3 border-t border-line-soft pt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-brand">แก้ไข / ลบ</summary>
                    <div className="mt-3 space-y-3">
                      <ActionForm action={updateTeachingOffering.bind(null, offering.id)} variant="secondary">
                        <OfferingFields offering={offering} />
                      </ActionForm>
                      <ActionForm
                        inline
                        variant="danger"
                        submitLabel="ลบการเปิดสอน"
                        confirmText="ลบการเปิดสอนนี้?"
                        action={deleteTeachingOffering.bind(null, offering.id)}
                      />
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
