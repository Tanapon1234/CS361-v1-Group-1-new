'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** What the signed-in user may use (from lib/auth/permissions.ts, computed on the server) */
export interface SidebarAccess {
  assess: boolean;
  review: boolean;
  executive: boolean;
  admin: boolean;
  /** Plain lecturer: a shorter menu about their own data only */
  lecturerOnly: boolean;
  /** Own lecturer id, for the "my profile" link */
  selfId: string | null;
}

interface Item {
  href: string;
  label: string;
  /** Shown only when this access flag is on */
  needs?: keyof SidebarAccess;
  /** Other paths that keep this item highlighted */
  alsoActiveOn?: string[];
  /** A different label for admins (they get more on the page) */
  adminLabel?: string;
}

type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  { title: '', items: [{ href: '/manage', label: 'ภาพรวมของฉัน' }] },
  {
    title: 'ภาระงานประจำภาค',
    items: [
      { href: '/manage/submissions', label: 'ใบภาระงาน' },
      { href: '/manage/summary', label: 'สรุปผลงานของฉัน' },
      { href: '/manage/teaching-offerings', label: 'การเปิดสอนของฉัน' },
      { href: '/manage/assessments', label: 'งานประเมินของฉัน', needs: 'assess' },
      {
        href: '/manage/rounds',
        label: 'รอบประเมิน',
        adminLabel: 'รอบและเกณฑ์ภาระงาน',
        alsoActiveOn: ['/manage/rubrics'],
      },
    ],
  },
  {
    title: 'ตรวจสอบ',
    items: [
      { href: '/manage/review', label: 'ตรวจสอบและรับรอง', needs: 'review' },
      { href: '/manage/review-assignments', label: 'มอบหมายผู้ตรวจ', needs: 'executive' },
      { href: '/manage/user-roles', label: 'กำหนดบทบาทผู้ใช้', needs: 'admin' },
      { href: '/manage/audit', label: 'ประวัติการแก้ไข', needs: 'admin' },
    ],
  },
  {
    title: 'ข้อมูลอาจารย์',
    items: [
      { href: '/manage/lecturers', label: 'อาจารย์' },
      { href: '/manage/work', label: 'ผลงานรายปี' },
      { href: '/manage/departments', label: 'สาขาวิชา' },
      { href: '/manage/publications', label: 'ผลงานตีพิมพ์' },
      { href: '/manage/research-interests', label: 'หัวข้อวิจัย' },
      { href: '/manage/expertise', label: 'ความเชี่ยวชาญ' },
    ],
  },
];

/** What a plain lecturer sees: their own sheets, profile and works; nothing about others */
function lecturerGroups(selfId: string | null): Group[] {
  return [
    { title: '', items: [{ href: '/manage', label: 'ภาพรวมของฉัน' }] },
    {
      title: 'ภาระงานประจำภาค',
      items: [
        { href: '/manage/submissions', label: 'ใบภาระงานของฉัน' },
        { href: '/manage/summary', label: 'สรุปผลงานของฉัน' },
        { href: '/manage/teaching-offerings', label: 'การเปิดสอนของฉัน' },
        { href: '/manage/assessments', label: 'งานประเมินของฉัน', needs: 'assess' },
        { href: '/manage/rounds', label: 'รอบประเมิน', alsoActiveOn: ['/manage/rubrics'] },
      ],
    },
    {
      title: 'ข้อมูลของฉัน',
      items: [
        ...(selfId ? [{ href: `/manage/lecturers/${selfId}`, label: 'โปรไฟล์ของฉัน' }] : []),
        { href: '/manage/publications', label: 'ผลงานตีพิมพ์ของฉัน' },
        { href: '/manage/work', label: 'ผลงานรายปีของฉัน' },
      ],
    },
    {
      // A plain reviewer is a lecturer too; this is the only "about others" thing they get
      title: 'ตรวจสอบ',
      items: [{ href: '/manage/review', label: 'ตรวจสอบและรับรอง', needs: 'review' }],
    },
  ];
}

export function ManageSidebar({ access }: { access: SidebarAccess }) {
  const source = access.lecturerOnly ? lecturerGroups(access.selfId) : GROUPS;
  const groups = source.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.needs || access[item.needs]),
  })).filter((group) => group.items.length > 0);
  const pathname = usePathname();
  const isActive = (item: Item) =>
    [item.href, ...(item.alsoActiveOn ?? [])].some((href) =>
      href === '/manage' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
    );

  return (
    <nav
      aria-label="เมนูระบบจัดการ"
      className="overflow-x-auto rounded-xl border border-line bg-surface-alt p-2 lg:sticky lg:top-28"
    >
      <div className="flex min-w-max gap-4 lg:block lg:min-w-0 lg:space-y-4">
        {groups.map((group) => (
          <div key={group.title || 'home'}>
            {group.title ? (
              <p className="hidden px-3 pb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase lg:block">
                {group.title}
              </p>
            ) : null}
            <ul className="flex gap-1 lg:block lg:space-y-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive(item) ? 'page' : undefined}
                    className={
                      isActive(item)
                        ? 'block rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold whitespace-nowrap text-brand'
                        : 'block rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand'
                    }
                  >
                    {access.admin && item.adminLabel ? item.adminLabel : item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
