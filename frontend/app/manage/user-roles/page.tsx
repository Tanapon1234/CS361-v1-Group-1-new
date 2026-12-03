import type { Metadata } from 'next';
import Link from 'next/link';
import { X } from 'lucide-react';

import { appointDeptChair } from '@/app/manage/actions/people';
import { grantUserRole, revokeUserRole } from '@/app/manage/actions/user-roles';
import { ActionForm } from '@/components/manage/action-form';
import { Field, inputClass, Notice, PageHeader } from '@/components/manage/ui';
import { isAdmin } from '@/lib/auth/permissions';
import {
  listDepartments,
  listLecturers,
  listReviewerAssignments,
  listUserRoles,
  MAX_PAGE,
  settle,
} from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatDate, ROLE_LABEL } from '@/lib/backend/labels';
import { chairsByDepartment, isoDay } from '@/lib/dept-chairs';

export const metadata: Metadata = { title: 'บทบาทผู้ใช้' };

const ICON_BUTTON =
  'flex size-9 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50';

const unique = (names: string[]) => [...new Set(names)].sort((a, b) => a.localeCompare(b, 'th'));

/** Names in a line; past `max`, the rest become a count */
function Names({ names, empty }: { names: string[]; empty: string }) {
  if (names.length === 0) return <span className="text-ink-muted">{empty}</span>;
  const max = 4;
  const shown = names.slice(0, max).join(', ');
  return (
    <span className="text-ink">
      {shown}
      {names.length > max ? <span className="text-ink-muted"> และอีก {names.length - max} คน</span> : null}
    </span>
  );
}

export default async function UserRolesPage() {
  const me = await getCurrentUser();
  if (!isAdmin(me)) {
    return (
      <div className="space-y-6">
        <PageHeader title="บทบาทผู้ใช้" />
        <Notice tone="error">หน้านี้สำหรับผู้ดูแลระบบเท่านั้น</Notice>
      </div>
    );
  }

  const [lecturers, roles, departments, chairs, assignments, staff] = await Promise.all([
    listLecturers({ is_active: true, limit: MAX_PAGE }),
    settle(listUserRoles()),
    listDepartments(true),
    chairsByDepartment(),
    settle(listReviewerAssignments()),
    settle(listLecturers({ kind: 'staff', is_active: true, limit: MAX_PAGE })),
  ]);
  const granted = roles.data?.items ?? [];
  const admins = granted.filter((row) => row.role === 'admin');
  const chairNames = unique([...chairs.values()].flat().map((chair) => chair.lecturer.name_th));
  const reviewerNames = unique((assignments.data?.items ?? []).map((a) => a.reviewer_name_th));
  const staffNames = unique((staff.data?.items ?? []).map((s) => s.name_th));

  // Who holds each right, and where it is decided: the page's one overview
  const rights = [
    {
      label: 'ผู้ดูแลระบบ',
      names: unique(admins.map((row) => row.lecturer_name_th)),
      empty: 'ยังไม่มีในระบบ (ใช้ Cognito group)',
      source: 'แต่งตั้งที่หน้านี้',
      href: '#admins',
    },
    {
      label: 'หัวหน้าสาขา',
      names: chairNames,
      empty: 'ยังไม่มี',
      source: 'ได้จากตำแหน่งหัวหน้าสาขา',
      href: '#chairs',
    },
    {
      label: 'อาจารย์ผู้ตรวจ',
      names: reviewerNames,
      empty: 'ยังไม่มีการมอบหมาย',
      source: 'ได้จากการมอบหมายในแต่ละรอบ',
      href: '/manage/review-assignments',
    },
    {
      label: 'เจ้าหน้าที่',
      names: staffNames,
      empty: 'ยังไม่มีบัญชี',
      source: 'บัญชีแยกจากอาจารย์',
      href: '/manage/staff',
    },
  ];

  return (
    <div className="space-y-10">
      <PageHeader title="บทบาทผู้ใช้" description="ใครมีสิทธิ์อะไรในระบบ และเปลี่ยนได้ที่ไหน มีผลทันทีโดยไม่ต้องเข้าสู่ระบบใหม่" />

      <section aria-label="สิทธิ์ในระบบ">
        <ul className="divide-y divide-line-soft border-y border-line">
          {rights.map((right) => (
            <li
              key={right.label}
              className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-baseline"
            >
              <span className="font-semibold text-ink">{right.label}</span>
              <span className="min-w-0 text-sm">
                <Names names={right.names} empty={right.empty} />
                {right.names.length ? (
                  <span className="ml-2 text-xs tabular-nums text-ink-muted">{right.names.length} คน</span>
                ) : null}
              </span>
              <Link
                href={right.href}
                className="text-sm text-ink-muted underline-offset-4 transition-colors duration-150 hover:text-brand hover:underline"
              >
                {right.source}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section id="chairs" aria-labelledby="chairs-title" className="scroll-mt-6 space-y-4">
        <div>
          <h2 id="chairs-title" className="text-lg font-semibold text-ink">
            หัวหน้าสาขา
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            ได้สิทธิ์ดูภาพรวมสาขา มอบหมายผู้ตรวจ และลงนามใบภาระงาน แต่งตั้งคนใหม่แล้ววาระของคนเดิมสิ้นสุดวันก่อนหน้าให้เอง
          </p>
        </div>
        {departments.items.map((department) => {
          const held = chairs.get(department.id) ?? [];
          return (
            <article key={department.id} className="rounded-xl border border-line">
              <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line-soft px-5 py-4">
                <h3 className="font-semibold text-ink">สาขา{department.name_th}</h3>
                {held.length > 1 ? (
                  <p className="text-sm font-medium text-brand">
                    มีหัวหน้าสาขา {held.length} คนพร้อมกัน แต่งตั้งใหม่เพื่อให้เหลือคนเดียว
                  </p>
                ) : held.length === 0 ? (
                  <p className="text-sm font-medium text-brand">ยังไม่มีหัวหน้าสาขา</p>
                ) : null}
              </header>
              {held.length ? (
                <ul className="divide-y divide-line-soft px-5">
                  {held.map((chair) => (
                    <li key={chair.position.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
                      <Link
                        href={`/manage/lecturers/${chair.lecturer.lecturer_id}`}
                        className="font-medium text-ink transition-colors duration-150 hover:text-brand"
                      >
                        {chair.lecturer.name_th}
                      </Link>
                      <span className="text-sm tabular-nums text-ink-muted">
                        ตั้งแต่ {formatDate(chair.position.start_date)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <ActionForm
                action={appointDeptChair}
                submitLabel="แต่งตั้ง"
                variant="secondary"
                resetOnSuccess
                className="grid gap-3 border-t border-line-soft bg-surface-alt px-5 py-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end"
              >
                <input type="hidden" name="department_id" value={department.id} />
                <Field label="หัวหน้าสาขาคนใหม่">
                  <select name="lecturer_id" required defaultValue="" className={inputClass}>
                    <option value="" disabled>
                      เลือกอาจารย์
                    </option>
                    {lecturers.items
                      .filter((l) => l.department_id === department.id)
                      .map((lecturer) => (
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
            </article>
          );
        })}
      </section>

      <section id="admins" aria-labelledby="admins-title" className="scroll-mt-6 space-y-4">
        <div>
          <h2 id="admins-title" className="text-lg font-semibold text-ink">
            ผู้ดูแลระบบ
          </h2>
          <p className="mt-1 text-sm text-ink-muted">จัดการข้อมูลหลัก อาจารย์ เจ้าหน้าที่ รอบประเมิน และบทบาทในหน้านี้</p>
        </div>
        {roles.error ? <Notice tone="error">{roles.error}</Notice> : null}
        <div className="rounded-xl border border-line">
          {granted.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-muted">ยังไม่มีผู้ดูแลระบบที่แต่งตั้งในระบบ</p>
          ) : (
            <ul className="divide-y divide-line-soft px-3 py-1">
              {granted.map((row) => (
                <li key={`${row.lecturer_id}-${row.role}`} className="flex min-h-12 items-center justify-between gap-3 pl-2">
                  <span className="min-w-0 truncate text-sm text-ink">
                    {row.lecturer_name_th}
                    {row.role !== 'admin' ? (
                      <span className="text-ink-muted"> · {ROLE_LABEL[row.role] ?? row.role} (แถวเก่า)</span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="hidden text-xs tabular-nums text-ink-muted sm:inline">
                      ตั้งแต่ {formatDate(row.created_at.slice(0, 10))}
                    </span>
                    <ActionForm
                      inline
                      action={revokeUserRole.bind(null, row.lecturer_id, row.role)}
                      confirmText={`ถอนบทบาท ${ROLE_LABEL[row.role] ?? row.role} ของ ${row.lecturer_name_th}?`}
                      buttonLabel={`ถอน ${row.lecturer_name_th}`}
                      buttonClassName={ICON_BUTTON}
                      submitLabel={<X aria-hidden size={16} strokeWidth={1.75} />}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ActionForm
            action={grantUserRole}
            submitLabel="เพิ่มผู้ดูแลระบบ"
            variant="secondary"
            resetOnSuccess
            className="grid gap-3 border-t border-line-soft bg-surface-alt px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
          >
            <input type="hidden" name="role" value="admin" />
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
          </ActionForm>
        </div>
        <p className="text-xs text-ink-muted">
          ผู้ที่อยู่ใน Cognito group admin ไม่แสดงที่นี่ และยังเป็นผู้ดูแลระบบจนกว่าจะลบออกจาก group ใน AWS
        </p>
      </section>
    </div>
  );
}
