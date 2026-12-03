import type { Metadata } from 'next';
import { ChevronDown } from 'lucide-react';
import { notFound } from 'next/navigation';

import {
  createPosition,
  deletePosition,
  endPosition,
  setLecturerActive,
  updateLecturer,
} from '@/app/manage/actions/people';
import { ActionForm } from '@/components/manage/action-form';
import { LecturerFields } from '@/components/manage/lecturer-fields';
import { LecturerHeader } from '@/components/manage/lecturer-tabs';
import { Field, Section, inputClass } from '@/components/manage/ui';
import { keepToSelf } from '@/lib/auth/guards';
import { canEditLecturer, canManage } from '@/lib/auth/permissions';
import { getLecturer, listDepartments, listPositions } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { DEPARTMENT_POSITIONS, POSITION_LABEL, formatDate } from '@/lib/backend/labels';
import type { Position, PositionCode } from '@/types/backend';

export const metadata: Metadata = { title: 'ข้อมูลอาจารย์' };

export default async function LecturerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await keepToSelf(id);
  const lecturer = await getLecturer(id);
  if (!lecturer) notFound();

  // A staff account has no positions (the backend answers 404), so it never asks for them
  const staff = lecturer.kind === 'staff';
  const [departments, positions, me] = await Promise.all([
    listDepartments(),
    staff ? Promise.resolve({ items: [] as Position[] }) : listPositions(id),
    getCurrentUser(),
  ]);
  const manage = canManage(me);
  const editable = canEditLecturer(me, id);
  const departmentName = new Map(departments.items.map((d) => [d.id, d.name_th]));
  const today = new Date().toISOString().slice(0, 10);

  // Current terms first, then ended ones, newest start first within each
  const sorted = [...positions.items].sort(
    (a, b) =>
      Number(Boolean(a.end_date && a.end_date < today)) - Number(Boolean(b.end_date && b.end_date < today)) ||
      b.start_date.localeCompare(a.start_date),
  );

  return (
    // A section straight under the tabs drops its own rule, so the tabs line is the only one
    <div className="space-y-10 [&>nav+section]:border-t-0 [&>nav+section]:pt-0">
      <LecturerHeader lecturer={lecturer} current={`/manage/lecturers/${id}`} />

      {/* A viewer reads everything in the header; only an editor gets the form */}
      {editable ? (
        <section aria-labelledby="lecturer-info">
          <h2 id="lecturer-info" className="sr-only">
            แก้ไขข้อมูลทั่วไป
          </h2>
          <ActionForm action={updateLecturer.bind(null, id)} className="space-y-2 sm:[&>[data-submit-row]]:pl-48">
            <LecturerFields
              lecturer={lecturer}
              departments={departments.items}
              mode={manage ? 'staff' : 'self'}
              staffAccount={staff}
            />
          </ActionForm>
        </section>
      ) : null}

      {staff ? null : (
        <Section title="ตำแหน่งบริหาร" description="ให้สิทธิ์ประเมินและลงนาม และนับเป็นภาระงานข้อ 3.1/3.2">
          {sorted.length === 0 ? (
            <p className="text-sm text-ink-muted">ยังไม่มีตำแหน่ง</p>
          ) : (
            <ul className="divide-y divide-line-soft border-y border-line-soft">
              {sorted.map((position) => {
                const ended = Boolean(position.end_date && position.end_date < today);
                const term = position.end_date
                  ? `${formatDate(position.start_date)} – ${formatDate(position.end_date)}`
                  : `ตั้งแต่ ${formatDate(position.start_date)}`;
                return (
                  <li
                    key={position.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className={`font-medium ${ended ? 'text-ink-muted' : 'text-ink'}`}>
                        {POSITION_LABEL[position.position]}
                      </p>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        {position.department_id ? `สาขา${departmentName.get(position.department_id) ?? ''}` : 'ระดับคณะ'}{' '}
                        · {term}
                        {ended ? ' · หมดวาระแล้ว' : ''}
                      </p>
                    </div>
                    {manage ? (
                      <div className="flex flex-wrap items-start gap-2">
                        <ActionForm
                          action={endPosition.bind(null, id, position.id)}
                          submitLabel="บันทึกวันสิ้นสุด"
                          variant="secondary"
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="date"
                            name="end_date"
                            defaultValue={position.end_date ?? ''}
                            aria-label={`วันสิ้นสุดวาระ${POSITION_LABEL[position.position]} (เว้นว่าง = ยังดำรงตำแหน่ง)`}
                            className={`${inputClass} w-40`}
                          />
                        </ActionForm>
                        <ActionForm
                          inline
                          variant="danger"
                          action={deletePosition.bind(null, id, position.id)}
                          submitLabel="ลบ"
                          confirmText="ลบเฉพาะกรณีบันทึกผิด ถ้าหมดวาระให้ใส่วันสิ้นสุดแทน ยืนยันลบ?"
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {manage ? (
            <details open={sorted.length === 0} className="group mt-6">
              <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-brand hover:text-brand-hover [&::-webkit-details-marker]:hidden">
                แต่งตั้งตำแหน่ง
                <ChevronDown
                  aria-hidden
                  className="h-4 w-4 transition-transform duration-200 group-open:rotate-180"
                  strokeWidth={1.5}
                />
              </summary>
              <ActionForm
                action={createPosition.bind(null, id)}
                submitLabel="แต่งตั้ง"
                resetOnSuccess
                className="mt-4 space-y-4"
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="ตำแหน่ง">
                    <select name="position" required className={inputClass}>
                      {(Object.keys(POSITION_LABEL) as PositionCode[]).map((code) => (
                        <option key={code} value={code}>
                          {POSITION_LABEL[code]}
                          {DEPARTMENT_POSITIONS.includes(code) ? ' (ระดับสาขา)' : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="สาขา" hint="ต้องระบุเมื่อเป็นตำแหน่งระดับสาขา">
                    <select name="department_id" defaultValue={lecturer.department_id ?? ''} className={inputClass}>
                      <option value="">ระดับคณะ</option>
                      {departments.items.map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.name_th}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="เริ่มวาระ">
                    <input type="date" name="start_date" required defaultValue={today} className={inputClass} />
                  </Field>
                  <Field label="สิ้นสุดวาระ" hint="เว้นว่างถ้ายังไม่กำหนด">
                    <input type="date" name="end_date" className={inputClass} />
                  </Field>
                </div>
              </ActionForm>
            </details>
          ) : null}
        </Section>
      )}

      {manage ? (
        <Section title={lecturer.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-prose text-sm text-ink-muted">
              {lecturer.is_active
                ? 'อาจารย์จะเข้าระบบไม่ได้ สร้างใบภาระงานไม่ได้ และไม่แสดงบนเว็บคณะ ข้อมูลเดิมยังอยู่ครบ'
                : 'อาจารย์จะกลับมาเข้าระบบได้และแสดงบนเว็บคณะอีกครั้ง'}
            </p>
            <ActionForm
              inline
              variant={lecturer.is_active ? 'danger' : 'secondary'}
              action={setLecturerActive.bind(null, id, !lecturer.is_active)}
              submitLabel={lecturer.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
              confirmText={lecturer.is_active ? `ปิดใช้งาน ${lecturer.name_th}?` : undefined}
            />
          </div>
        </Section>
      ) : null}
    </div>
  );
}
