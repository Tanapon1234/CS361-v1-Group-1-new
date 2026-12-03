import type { Metadata } from 'next';
import Link from 'next/link';

import { createStaffAccount } from '@/app/manage/actions/people';
import { ActionForm } from '@/components/manage/action-form';
import {
  Badge,
  EmptyNote,
  Field,
  inputClass,
  Notice,
  PageHeader,
  rowLinkClass,
  Section,
  Table,
  Td,
} from '@/components/manage/ui';
import { isAdmin } from '@/lib/auth/permissions';
import { listDepartments, listLecturers, MAX_PAGE } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';

export const metadata: Metadata = { title: 'เจ้าหน้าที่' };

/**
 * Department staff accounts (เจ้าหน้าที่, #399). A staff account is not a lecturer: it enters
 * teaching offerings for its department's lecturers, reads their workload sheets and edits its own
 * name, nothing more. Only an admin creates one; editing and closing go through its profile page.
 */
export default async function StaffPage() {
  const me = await getCurrentUser();
  if (!isAdmin(me)) {
    return (
      <div className="space-y-6">
        <PageHeader title="เจ้าหน้าที่" />
        <Notice tone="error">หน้านี้สำหรับผู้ดูแลระบบเท่านั้น</Notice>
      </div>
    );
  }

  const [staff, departments] = await Promise.all([
    listLecturers({ kind: 'staff', limit: MAX_PAGE }),
    listDepartments(true),
  ]);
  const departmentName = new Map(departments.items.map((d) => [d.id, d.name_th]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="เจ้าหน้าที่"
        description="บัญชีเจ้าหน้าที่สาขาแยกจากอาจารย์ ไม่อยู่ในรายชื่ออาจารย์ เว็บไซต์ และรายงาน เจ้าหน้าที่ใส่รายวิชาที่สอนให้อาจารย์ในสาขาของตัวเอง ดูใบภาระงานของสาขา และแก้ชื่อในโปรไฟล์ของตัวเองได้เท่านั้น"
      />

      <Section title="สร้างบัญชีเจ้าหน้าที่">
        <ActionForm
          action={createStaffAccount}
          submitLabel="สร้างบัญชี"
          resetOnSuccess
          className="grid gap-3 sm:grid-cols-2"
        >
          <Field label="ชื่อ-นามสกุล">
            <input name="name_th" required maxLength={255} className={inputClass} />
          </Field>
          <Field label="อีเมล" hint="ใช้อีเมลนี้เข้าสู่ระบบ">
            <input name="email" type="email" required className={inputClass} />
          </Field>
          <Field label="สาขาวิชา">
            <select name="department_id" required defaultValue="" className={inputClass}>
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
          <Field label="โทรศัพท์">
            <input name="phone" maxLength={50} className={inputClass} />
          </Field>
        </ActionForm>
      </Section>

      <Section title="บัญชีเจ้าหน้าที่">
        {staff.items.length === 0 ? (
          <EmptyNote>ยังไม่มีบัญชีเจ้าหน้าที่</EmptyNote>
        ) : (
          <Table head={['ชื่อ', 'สาขา', 'อีเมล', 'สถานะ', '']}>
            {staff.items.map((account) => (
              <tr key={account.lecturer_id}>
                <Td className="font-medium text-ink">{account.name_th}</Td>
                <Td>{departmentName.get(account.department_id ?? -1) ?? '–'}</Td>
                <Td>{account.email}</Td>
                <Td>
                  {account.is_active ? (
                    <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">เปิดใช้งาน</Badge>
                  ) : (
                    <Badge>ปิดใช้งาน</Badge>
                  )}
                </Td>
                <Td>
                  <Link href={`/manage/lecturers/${account.lecturer_id}`} className={rowLinkClass}>
                    จัดการ
                  </Link>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}
