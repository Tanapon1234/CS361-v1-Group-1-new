import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { logout } from '@/app/login/actions';
import { signOut } from '@/app/manage/actions/session';
import { ManageSidebar } from '@/components/manage/sidebar';
import { secondaryButtonClass } from '@/components/manage/ui';
import { cognitoEnabled } from '@/lib/auth/cognito';
import {
  canOpenReviewPage,
  isAdmin,
  isExecutive,
  isLecturerOnly,
  isStaffOnly,
  mayAssess,
} from '@/lib/auth/permissions';
import { listTeachingOfferings } from '@/lib/backend/api';
import { BackendError, getCurrentUser } from '@/lib/backend/client';
import { termGroups } from '@/lib/timetable';
import { ROLE_LABEL } from '@/lib/backend/labels';
import type { Me } from '@/types/backend';

export const metadata: Metadata = {
  title: { default: 'ระบบจัดการ', template: '%s | ระบบจัดการ' },
  robots: { index: false },
};

/** Who is signed in, shown on every /manage page */
async function CurrentUserBar() {
  const cognito = cognitoEnabled();
  let me: Me | null = null;
  let problem: string | null = null;
  try {
    me = await getCurrentUser();
  } catch (error) {
    problem = error instanceof BackendError ? error.message : 'โหลดข้อมูลผู้ใช้ไม่สำเร็จ';
  }
  const roles = (me?.roles ?? [])
    .filter((role) => role !== 'lecturer' && role in ROLE_LABEL)
    .map((role) => ROLE_LABEL[role]);

  return (
    <div className="border-b border-line bg-surface-alt print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-6">
        <p className="text-ink-muted">
          {problem ? (
            <span className="text-brand">{problem}</span>
          ) : me ? (
            <>
              {cognito ? 'เข้าสู่ระบบในชื่อ' : 'กำลังใช้งานในชื่อ'} <strong className="text-ink">{me.lecturer.name_th}</strong>
              {roles.length ? <span> · {roles.join(', ')}</span> : null}
            </>
          ) : cognito ? (
            'ยังไม่ได้เข้าสู่ระบบ'
          ) : (
            'ยังไม่ได้เลือกผู้ใช้งาน'
          )}
        </p>
        <div className="flex gap-2">
          {cognito ? (
            me ? (
              <form action={logout}>
                <button type="submit" className={secondaryButtonClass}>
                  ออกจากระบบ
                </button>
              </form>
            ) : (
              <Link href="/login" className={secondaryButtonClass}>
                เข้าสู่ระบบ
              </Link>
            )
          ) : (
            <>
              <Link href="/manage/switch-user" className={secondaryButtonClass}>
                {me ? 'สลับผู้ใช้' : 'เลือกผู้ใช้งาน'}
              </Link>
              {me ? (
                <form action={signOut}>
                  <button type="submit" className={secondaryButtonClass}>
                    ออกจากระบบ
                  </button>
                </form>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function ManageLayout({ children }: { children: ReactNode }) {
  const me = await getCurrentUser().catch(() => null);
  // Courses staff added for this lecturer that wait for them: a red count on the menu, linking
  // straight to the first term that has one
  const pending =
    me && !isStaffOnly(me)
      ? (await listTeachingOfferings(me.lecturer.lecturer_id).catch(() => null))?.items.filter(
          (offering) => !offering.confirmed_by_owner,
        ) ?? []
      : [];
  const pendingTerm = termGroups(pending)[0];
  return (
    <div>
      <CurrentUserBar />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 lg:py-10 print:block print:max-w-none print:p-0">
        <aside className="mb-6 lg:mb-0 lg:border-r lg:border-line lg:pr-4 print:hidden">
          <ManageSidebar
            access={{
              assess: mayAssess(me),
              review: canOpenReviewPage(me),
              executive: isExecutive(me),
              admin: isAdmin(me),
              lecturerOnly: isLecturerOnly(me),
              staffOnly: isStaffOnly(me),
              pendingOfferings: pendingTerm
                ? { count: pending.length, href: `/manage/teaching-offerings?term=${pendingTerm.key}` }
                : null,
              selfId: me?.lecturer.lecturer_id ?? null,
            }}
          />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
