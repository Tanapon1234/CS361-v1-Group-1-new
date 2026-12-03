import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { switchUser } from '@/app/manage/actions/session';
import { EmptyNote, Notice, PageHeader, Pager, inputClass, intParam, param, buttonClass, secondaryButtonClass, withQuery } from '@/components/manage/ui';
import { MAX_PAGE, PAGE_SIZE } from '@/lib/backend/api';
import { cognitoEnabled } from '@/lib/auth/cognito';
import { ROLE_LABEL } from '@/lib/backend/labels';
import { backend, currentLecturerId } from '@/lib/backend/client';
import type { Department, Lecturer, PageResponse } from '@/types/backend';

// Staff is not a role a lecturer can take: pick a staff account instead (#399)
const ROLE_CHOICES = (['reviewer', 'executive', 'admin'] as const).map((role) => [role, ROLE_LABEL[role]] as const);

export const metadata: Metadata = { title: 'เลือกผู้ใช้งาน' };

/**
 * This page is how a visitor with no cookie picks a user, so it cannot wait for one: the
 * backend refuses unsigned callers. The dev role header (accepted outside prod, with no
 * lecturer id) lets the two lists load.
 */
const PICKER_HEADERS = { 'X-Dev-Roles': 'admin' };

export default async function SwitchUserPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // With Cognito, people sign in for real
  if (cognitoEnabled()) redirect('/login');
  const params = await searchParams;
  const q = param(params.q);
  const offset = intParam(params.offset) ?? 0;
  const [lecturers, staff, departments, current, first] = await Promise.all([
    backend<PageResponse<Lecturer>>('GET', '/lecturers', {
      query: { q, is_active: true, limit: PAGE_SIZE, offset },
      headers: PICKER_HEADERS,
    }),
    backend<PageResponse<Lecturer>>('GET', '/lecturers', {
      query: { q, is_active: true, kind: 'staff', limit: MAX_PAGE },
      headers: PICKER_HEADERS,
    }),
    backend<PageResponse<Department>>('GET', '/departments', {
      query: { limit: MAX_PAGE },
      headers: PICKER_HEADERS,
    }),
    currentLecturerId(),
    backend<PageResponse<Lecturer>>('GET', '/lecturers', {
      query: { is_active: true, limit: 1 },
      headers: PICKER_HEADERS,
    }),
  ]);
  // Admin is a role on a lecturer account, not an account: act as the current lecturer, or the first one
  const currentLecturer =
    current && !staff.items.some((s) => s.lecturer_id === current)
      ? (lecturers.items.find((l) => l.lecturer_id === current) ??
        (await backend<Lecturer>('GET', `/lecturers/${current}`, { headers: PICKER_HEADERS }).catch(() => null)))
      : null;
  const adminAs = currentLecturer ?? first.items[0] ?? null;
  const departmentName = new Map(departments.items.map((d) => [d.id, d.name_th]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="เลือกผู้ใช้งาน"
        description="โหมดพัฒนา (ยังไม่ได้ตั้ง COGNITO_CLIENT_ID): เลือกว่าจะทำงานในนามอาจารย์ท่านไหน และมีบทบาทอะไรเพิ่ม"
      />
      <Notice>
        ระบบส่งเป็น header X-Lecturer-Id และ X-Dev-Roles ซึ่ง backend เช็คสิทธิ์ตามบทบาทจริง
        (docs/v2/permissions.md) และไม่รับ header นี้ใน production
      </Notice>

      {adminAs ? (
        <form
          action={switchUser}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4"
        >
          <input type="hidden" name="lecturer_id" value={adminAs.lecturer_id} />
          <input type="hidden" name="roles" value="admin" />
          <div className="min-w-0">
            <p className="font-semibold text-ink">ผู้ดูแลระบบ</p>
            <p className="text-sm text-ink-muted">เข้าในนาม {adminAs.name_th} พร้อมบทบาทผู้ดูแลระบบ</p>
          </div>
          <button type="submit" className={buttonClass}>
            เข้าเป็นผู้ดูแลระบบ
          </button>
        </form>
      ) : null}

      <form className="flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="ค้นหาชื่อหรืออีเมล" className={inputClass} />
        <button type="submit" className={secondaryButtonClass}>
          ค้นหา
        </button>
      </form>

      {staff.items.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">บัญชีเจ้าหน้าที่</h2>
          <AccountCards accounts={staff.items} current={current} departmentName={departmentName} />
        </section>
      ) : null}

      <h2 className="text-base font-semibold text-ink">อาจารย์</h2>
      {lecturers.items.length === 0 ? (
        <EmptyNote>ไม่พบอาจารย์ที่เปิดใช้งาน เพิ่มได้ที่เมนู &quot;อาจารย์&quot;</EmptyNote>
      ) : (
        <AccountCards accounts={lecturers.items} current={current} departmentName={departmentName} />
      )}
      <Pager
        total={lecturers.meta.total}
        limit={PAGE_SIZE}
        offset={offset}
        hrefFor={(next) => withQuery('/manage/switch-user', { q, offset: next })}
      />
    </div>
  );
}

function AccountCards({
  accounts,
  current,
  departmentName,
}: {
  accounts: Lecturer[];
  current: string | null | undefined;
  departmentName: Map<number, string>;
}) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {accounts.map((lecturer) => (
        <li key={lecturer.lecturer_id} className="min-w-0">
          <form
            action={switchUser}
            className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
              lecturer.lecturer_id === current ? 'border-brand bg-brand-soft' : 'border-line'
            }`}
          >
            <input type="hidden" name="lecturer_id" value={lecturer.lecturer_id} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{lecturer.name_th}</p>
              <p className="truncate text-xs text-ink-muted">
                {[lecturer.rank, departmentName.get(lecturer.department_id ?? -1), lecturer.email]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {lecturer.kind === 'staff' ? null : (
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {ROLE_CHOICES.map(([value, label]) => (
                    <label key={value} className="flex items-center gap-1 text-xs text-ink-muted">
                      <input type="checkbox" name="roles" value={value} className="h-3.5 w-3.5 accent-brand" />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <button type="submit" className={secondaryButtonClass}>
              {lecturer.lecturer_id === current ? 'กำลังใช้งาน' : 'ใช้ชื่อนี้'}
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
