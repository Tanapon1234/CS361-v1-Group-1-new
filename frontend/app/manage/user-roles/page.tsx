import type { Metadata } from 'next';

import Link from 'next/link';

import { appointDeptChair } from '@/app/manage/actions/people';
import { grantUserRole, revokeUserRole } from '@/app/manage/actions/user-roles';
import { ActionForm } from '@/components/manage/action-form';
import { EmptyNote, Field, inputClass, Notice, PageHeader, Section, Table, Td } from '@/components/manage/ui';
import { isAdmin } from '@/lib/auth/permissions';
import { listDepartments, listLecturers, listUserRoles, MAX_PAGE, settle } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatDate, formatDateTime, ROLE_LABEL } from '@/lib/backend/labels';
import { chairsByDepartment, isoDay } from '@/lib/dept-chairs';

export const metadata: Metadata = { title: 'กำหนดบทบาทผู้ใช้' };

/** Roles an admin can grant. The department head comes from the head position, the
 * reviewer from a reviewer assignment and staff is an account of its own (#399, the staff
 * page); lecturer is implicit. */
const GRANTABLE = (['admin'] as const).map((value) => ({ value, label: ROLE_LABEL[value] }));

export default async function UserRolesPage() {
  const me = await getCurrentUser();
  if (!isAdmin(me)) {
    return (
      <div className="space-y-6">
        <PageHeader title="กำหนดบทบาทผู้ใช้" />
        <Notice tone="error">หน้านี้สำหรับผู้ดูแลระบบเท่านั้น</Notice>
      </div>
    );
  }

  const [lecturers, roles, departments, chairs] = await Promise.all([
    listLecturers({ is_active: true, limit: MAX_PAGE }),
    settle(listUserRoles()),
    listDepartments(true),
    chairsByDepartment(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="กำหนดบทบาทผู้ใช้"
        description="ให้หรือถอนบทบาทผู้ดูแลระบบ มีผลทันทีโดยไม่ต้องเข้าสู่ระบบใหม่ หัวหน้าสาขาได้จากตำแหน่งหัวหน้าสาขาที่เมนู อาจารย์ → ตำแหน่งบริหาร อาจารย์ผู้ตรวจได้จากการมอบหมายผู้ตรวจในแต่ละรอบ ส่วนเจ้าหน้าที่สาขาเป็นบัญชีแยก สร้างที่เมนู เจ้าหน้าที่"
      />

      <Section
        title="หัวหน้าสาขา"
        description="ผู้ดำรงตำแหน่งหัวหน้าสาขาได้สิทธิ์หัวหน้าสาขาทันที (ภาพรวมสาขา มอบหมายผู้ตรวจ ลงนามใบภาระงาน) แต่งตั้งคนใหม่แล้ววาระของคนเดิมจะสิ้นสุดวันก่อนหน้าให้เอง"
      >
        <ul className="divide-y divide-line-soft border-y border-line-soft">
          {departments.items.map((department) => {
            const held = chairs.get(department.id) ?? [];
            return (
              <li key={department.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <span className="text-sm text-ink-muted">สาขา{department.name_th}</span>
                {held.length === 0 ? (
                  <span className="text-sm font-medium text-brand">ยังไม่มีหัวหน้าสาขา</span>
                ) : (
                  <span className="text-sm text-ink">
                    {held.map((chair, index) => (
                      <span key={chair.position.id}>
                        {index > 0 ? ', ' : ''}
                        <Link
                          href={`/manage/lecturers/${chair.lecturer.lecturer_id}`}
                          className="font-medium hover:text-brand hover:underline"
                        >
                          {chair.lecturer.name_th}
                        </Link>
                        <span className="text-ink-muted"> · ตั้งแต่ {formatDate(chair.position.start_date)}</span>
                      </span>
                    ))}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <ActionForm
          action={appointDeptChair}
          submitLabel="แต่งตั้ง"
          resetOnSuccess
          className="mt-6 grid gap-3 sm:grid-cols-[1fr_1.5fr_10rem_auto] sm:items-end"
        >
          <Field label="สาขา">
            <select name="department_id" required defaultValue={departments.items.length === 1 ? departments.items[0].id : ''} className={inputClass}>
              <option value="" disabled>
                เลือกสาขา
              </option>
              {departments.items.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name_th}
                </option>
              ))}
            </select>
          </Field>
          <Field label="หัวหน้าสาขาคนใหม่">
            <select name="lecturer_id" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                เลือกอาจารย์
              </option>
              {lecturers.items.map((lecturer) => (
                <option key={lecturer.lecturer_id} value={lecturer.lecturer_id}>
                  {lecturer.name_th}
                </option>
              ))}
            </select>
          </Field>
          <Field label="เริ่มวาระ">
            <input type="date" name="start_date" required defaultValue={isoDay()} className={inputClass} />
          </Field>
        </ActionForm>
      </Section>

      <Section title="กำหนดบทบาทใหม่">
        <ActionForm
          action={grantUserRole}
          submitLabel="กำหนด"
          resetOnSuccess
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <Field label="อาจารย์">
            <select name="lecturer_id" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                เลือกอาจารย์
              </option>
              {lecturers.items.map((lecturer) => (
                <option key={lecturer.lecturer_id} value={lecturer.lecturer_id}>
                  {lecturer.name_th}
                </option>
              ))}
            </select>
          </Field>
          <Field label="บทบาท">
            <select name="role" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                เลือกบทบาท
              </option>
              {GRANTABLE.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </Field>
        </ActionForm>
      </Section>

      <Section title="บทบาทที่กำหนดไว้">
        {roles.error ? (
          <Notice tone="error">{roles.error}</Notice>
        ) : !roles.data?.items.length ? (
          <EmptyNote>ยังไม่มีบทบาทที่กำหนดในระบบ</EmptyNote>
        ) : (
          <Table head={['อาจารย์', 'บทบาท', 'กำหนดเมื่อ', '']}>
            {roles.data.items.map((row) => (
              <tr key={`${row.lecturer_id}-${row.role}`}>
                <Td>{row.lecturer_name_th}</Td>
                <Td>{ROLE_LABEL[row.role] ?? row.role}</Td>
                <Td className="whitespace-nowrap">{formatDateTime(row.created_at)}</Td>
                <Td>
                  <ActionForm
                    inline
                    variant="danger"
                    submitLabel="ถอน"
                    confirmText={`ถอนบทบาท ${ROLE_LABEL[row.role] ?? row.role} ของ ${row.lecturer_name_th}?`}
                    action={revokeUserRole.bind(null, row.lecturer_id, row.role)}
                  />
                </Td>
              </tr>
            ))}
          </Table>
        )}
        <p className="mt-3 text-xs text-zinc-500">
          บทบาทที่ตั้งไว้ใน Cognito group เดิมไม่แสดงที่นี่ และยังใช้งานได้จนกว่าจะลบ group นั้นใน AWS
        </p>
      </Section>
    </div>
  );
}
