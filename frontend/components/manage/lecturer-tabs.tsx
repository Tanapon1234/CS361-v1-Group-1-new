import { Mail, MapPin, Phone, UserRound } from 'lucide-react';
import Link from 'next/link';

import { Tabs } from '@/components/manage/ui';
import { listDepartments } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { isStaffAccount } from '@/lib/staff-account';
import type { Lecturer } from '@/types/backend';

/** The lecturer's photo, or a quiet placeholder when none is uploaded */
function Portrait({ lecturer }: { lecturer: Lecturer }) {
  const size = 'h-16 w-16 shrink-0 rounded-full border border-line sm:h-20 sm:w-20';
  if (!lecturer.profile_image_url) {
    return (
      <span aria-hidden className={`${size} grid place-items-center bg-surface-alt text-ink-muted`}>
        <UserRound className="h-7 w-7 sm:h-8 sm:w-8" strokeWidth={1.5} />
      </span>
    );
  }
  return (
    // The column holds an S3 key; the route redirects to a short-lived URL
    // eslint-disable-next-line @next/next/no-img-element -- signed S3 URL, not worth the image optimizer
    <img
      src={`/manage/lecturers/${lecturer.lecturer_id}/profile-image?v=${encodeURIComponent(lecturer.profile_image_url)}`}
      alt=""
      className={`${size} bg-surface-alt object-cover`}
    />
  );
}

/** Header + tabs shared by the three /manage/lecturers/[id] pages */
export async function LecturerHeader({ lecturer, current }: { lecturer: Lecturer; current: string }) {
  const base = `/manage/lecturers/${lecturer.lecturer_id}`;
  const [departments, me] = await Promise.all([listDepartments(), getCurrentUser()]);
  // Your own profile is reached from the sidebar, not from the list, so it has no way back to the list
  const own = me?.lecturer.lecturer_id === lecturer.lecturer_id;
  // Department staff have no academic data, photo or CV: their profile is the one page
  const staff = await isStaffAccount(lecturer.lecturer_id, me);
  const department = departments.items.find((d) => d.id === lecturer.department_id);
  const affiliation = [lecturer.rank, department ? `สาขา${department.name_th}` : null].filter(Boolean).join(' · ');
  const phone = [lecturer.phone, lecturer.phone_extension ? `ต่อ ${lecturer.phone_extension}` : null]
    .filter(Boolean)
    .join(' ');
  const contact: { icon: typeof Mail; text: string; href?: string }[] = [
    { icon: Mail, text: lecturer.email, href: `mailto:${lecturer.email}` },
    ...(lecturer.office ? [{ icon: MapPin, text: lecturer.office }] : []),
    ...(phone ? [{ icon: Phone, text: phone }] : []),
  ];

  return (
    <>
      <header className="mb-8">
        {own ? null : (
          <Link
            href="/manage/lecturers"
            className="mb-4 inline-block text-sm font-medium text-ink-muted hover:text-brand"
          >
            ← รายชื่ออาจารย์
          </Link>
        )}
        <div className="flex items-start gap-4 sm:gap-6">
          <Portrait lecturer={lecturer} />
          <div className="min-w-0 sm:pt-1">
            <h1
              className={`text-2xl font-semibold tracking-tight ${lecturer.is_active ? 'text-ink' : 'text-ink-muted'}`}
            >
              {lecturer.name_th}
            </h1>
            {lecturer.name_en ? <p className="mt-0.5 text-sm text-ink-muted">{lecturer.name_en}</p> : null}
            {affiliation ? <p className="mt-2 text-sm text-ink">{affiliation}</p> : null}
            {!lecturer.is_active ? (
              <p className="mt-1 text-sm text-ink-muted">ปิดใช้งานแล้ว เข้าระบบไม่ได้และไม่แสดงบนเว็บคณะ</p>
            ) : null}
          </div>
        </div>
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted sm:pl-26">
          {contact.map(({ icon: Icon, text, href }) => (
            <li key={text} className="flex min-w-0 items-center gap-2">
              <Icon aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              {href ? (
                <a href={href} className="truncate hover:text-brand">
                  {text}
                </a>
              ) : (
                <span className="truncate">{text}</span>
              )}
            </li>
          ))}
        </ul>
      </header>
      {staff ? null : (
        <Tabs
          current={current}
          items={[
            { href: base, label: 'ข้อมูลและตำแหน่ง' },
            { href: `${base}/academic`, label: 'ข้อมูลวิชาการ' },
            { href: `${base}/files`, label: 'รูปและ CV' },
          ]}
        />
      )}
    </>
  );
}
