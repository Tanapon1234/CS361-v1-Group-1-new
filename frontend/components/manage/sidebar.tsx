'use client';

import {
  Award,
  BookOpen,
  Building2,
  CalendarRange,
  ChartBarStacked,
  ChartColumn,
  CircleUserRound,
  ClipboardCheck,
  FileText,
  Gauge,
  History,
  IdCard,
  House,
  ListChecks,
  Menu,
  ScrollText,
  ShieldCheck,
  Tags,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';

import { CountBadge } from '@/components/manage/count-badge';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** What the signed-in user may use (from lib/auth/permissions.ts, computed on the server) */
export interface SidebarAccess {
  assess: boolean;
  review: boolean;
  executive: boolean;
  admin: boolean;
  /** Plain lecturer: a shorter menu about their own data only */
  lecturerOnly: boolean;
  /** Department staff: only the lecturers' teaching data and sheets, and their own profile */
  staffOnly: boolean;
  /** Own lecturer id, for the "my profile" link */
  selfId: string | null;
  /** Courses someone else (staff) added for this lecturer, waiting for them to confirm */
  pendingOfferings: { count: number; href: string } | null;
}

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown only when this access flag is on */
  needs?: keyof SidebarAccess;
  /** Other paths that keep this item highlighted */
  alsoActiveOn?: string[];
  /** A different label for admins (they get more on the page) */
  adminLabel?: string;
  /** Where the link goes when that differs from `href` (e.g. straight to the term to check) */
  linkHref?: string;
  /** A count of things waiting, shown in red */
  badge?: number;
}

type Group = { title: string; items: Item[] };

/**
 * Groups follow the job someone came to do: my own work, what I must check, running a
 * round, people and their works, master data, then admin-only tools. Which pages appear
 * is decided by the same access flags as before; only grouping and order are new.
 */
function fullGroups(selfId: string | null): Group[] {
  return [
    {
      title: 'งานของฉัน',
      items: [
        { href: '/manage', label: 'ภาพรวม', icon: House },
        { href: '/manage/submissions', label: 'ใบภาระงาน', icon: FileText },
        { href: '/manage/summary', label: 'สรุปภาระงานของฉัน', icon: ChartColumn },
        { href: '/manage/teaching-offerings', label: 'รายวิชาที่ฉันสอน', icon: BookOpen },
        ...(selfId ? [{ href: `/manage/lecturers/${selfId}`, label: 'โปรไฟล์ของฉัน', icon: CircleUserRound }] : []),
      ],
    },
    {
      title: 'ตรวจและประเมิน',
      items: [
        { href: '/manage/review', label: 'ตรวจสอบและรับรอง', icon: ClipboardCheck, needs: 'review' },
        { href: '/manage/assessments', label: 'งานประเมินของฉัน', icon: Gauge, needs: 'assess' },
      ],
    },
    {
      title: 'รอบประเมิน',
      items: [
        {
          href: '/manage/rounds',
          label: 'รอบประเมิน',
          adminLabel: 'รอบและเกณฑ์ภาระงาน',
          icon: CalendarRange,
          alsoActiveOn: ['/manage/rubrics'],
        },
        { href: '/manage/department-overview', label: 'ภาพรวมสาขา', icon: ChartBarStacked, needs: 'executive' },
        { href: '/manage/review-assignments', label: 'มอบหมายผู้ตรวจ', icon: UserPlus, needs: 'executive' },
      ],
    },
    {
      title: 'อาจารย์และผลงาน',
      items: [
        { href: '/manage/lecturers', label: 'อาจารย์', icon: Users },
        { href: '/manage/publications', label: 'ผลงานตีพิมพ์', icon: ScrollText },
      ],
    },
    {
      title: 'ข้อมูลหลัก',
      items: [
        { href: '/manage/departments', label: 'สาขาวิชา', icon: Building2, needs: 'admin' },
        { href: '/manage/research-interests', label: 'หัวข้อวิจัย', icon: Tags, needs: 'admin' },
        { href: '/manage/expertise', label: 'ความเชี่ยวชาญ', icon: Award, needs: 'admin' },
      ],
    },
    {
      title: 'ผู้ดูแลระบบ',
      items: [
        { href: '/manage/staff', label: 'เจ้าหน้าที่', icon: IdCard, needs: 'admin' },
        { href: '/manage/user-roles', label: 'บทบาทผู้ใช้', icon: ShieldCheck, needs: 'admin' },
        { href: '/manage/audit', label: 'ประวัติการแก้ไข', icon: History, needs: 'admin' },
      ],
    },
  ];
}

/** What department staff see: they help lecturers enter data and take it on, no work of their own */
function staffGroups(selfId: string | null): Group[] {
  return [
    {
      title: 'งานเจ้าหน้าที่',
      items: [
        { href: '/manage/teaching-offerings', label: 'รายวิชาที่สอน', icon: BookOpen },
        { href: '/manage/submissions', label: 'ใบภาระงานอาจารย์', icon: FileText },
        { href: '/manage/rounds', label: 'รอบประเมิน', icon: CalendarRange, alsoActiveOn: ['/manage/rubrics'] },
      ],
    },
    {
      title: 'ข้อมูลของฉัน',
      items: selfId ? [{ href: `/manage/lecturers/${selfId}`, label: 'โปรไฟล์ของฉัน', icon: CircleUserRound }] : [],
    },
  ];
}

/** What a plain lecturer sees: their own sheets, profile and works; nothing about others */
function lecturerGroups(selfId: string | null): Group[] {
  return [
    {
      title: 'งานของฉัน',
      items: [
        { href: '/manage', label: 'ภาพรวม', icon: House },
        { href: '/manage/submissions', label: 'ใบภาระงานของฉัน', icon: FileText },
        { href: '/manage/summary', label: 'สรุปภาระงานของฉัน', icon: ChartColumn },
        { href: '/manage/teaching-offerings', label: 'รายวิชาที่ฉันสอน', icon: BookOpen },
        { href: '/manage/rounds', label: 'เกณฑ์ประเมิน', icon: ListChecks, alsoActiveOn: ['/manage/rubrics'] },
      ],
    },
    {
      title: 'ข้อมูลของฉัน',
      items: [
        ...(selfId ? [{ href: `/manage/lecturers/${selfId}`, label: 'โปรไฟล์ของฉัน', icon: CircleUserRound }] : []),
        { href: '/manage/publications', label: 'ผลงานตีพิมพ์ของฉัน', icon: ScrollText },
      ],
    },
    {
      // A plain reviewer is a lecturer too; this is the only "about others" thing they get
      title: 'ตรวจและประเมิน',
      items: [
        { href: '/manage/review', label: 'ตรวจสอบและรับรอง', icon: ClipboardCheck, needs: 'review' },
        { href: '/manage/assessments', label: 'งานประเมินของฉัน', icon: Gauge, needs: 'assess' },
      ],
    },
  ];
}

/** The one item that owns the current path: the longest href (or alsoActiveOn) it falls under */
function activeHref(groups: Group[], pathname: string): string | null {
  let best: { href: string; length: number } | null = null;
  for (const item of groups.flatMap((group) => group.items)) {
    for (const path of [item.href, ...(item.alsoActiveOn ?? [])]) {
      const matches = path === '/manage' ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
      if (matches && (!best || path.length > best.length)) best = { href: item.href, length: path.length };
    }
  }
  return best?.href ?? null;
}

function NavGroups({
  groups,
  active,
  admin,
  onNavigate,
}: {
  groups: Group[];
  active: string | null;
  admin: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-2.5 pb-1 text-xs font-medium text-ink-muted">{group.title}</p>
          <ul className="space-y-px">
            {group.items.map((item) => {
              const current = item.href === active;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.linkHref ?? item.href}
                    onClick={onNavigate}
                    aria-current={current ? 'page' : undefined}
                    className={`relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors lg:min-h-9 ${
                      current
                        ? 'bg-line-soft font-medium text-ink before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-brand'
                        : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
                    }`}
                  >
                    <Icon aria-hidden size={18} strokeWidth={1.5} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">
                      {admin && item.adminLabel ? item.adminLabel : item.label}
                    </span>
                    {item.badge ? <CountBadge count={item.badge} label="รอยืนยัน" /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ManageSidebar({ access }: { access: SidebarAccess }) {
  const source = access.staffOnly
    ? staffGroups(access.selfId)
    : access.lecturerOnly
      ? lecturerGroups(access.selfId)
      : fullGroups(access.selfId);
  const groups = source
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => !item.needs || access[item.needs])
        .map((item) =>
          item.href === '/manage/teaching-offerings' && access.pendingOfferings && !access.staffOnly
            ? { ...item, linkHref: access.pendingOfferings.href, badge: access.pendingOfferings.count }
            : item,
        ),
    }))
    .filter((group) => group.items.length > 0);
  const pathname = usePathname();
  const active = activeHref(groups, pathname);
  const current = groups.flatMap((group) => group.items).find((item) => item.href === active);
  const CurrentIcon = current?.icon;

  const drawer = useRef<HTMLDialogElement>(null);
  const close = () => drawer.current?.close();
  // A new page (link, back button) closes the drawer
  useEffect(() => {
    drawer.current?.close();
  }, [pathname]);

  return (
    <>
      {/* Desktop: a quiet column next to the content */}
      <nav aria-label="เมนูระบบจัดการ" className="hidden lg:sticky lg:top-28 lg:block">
        <NavGroups groups={groups} active={active} admin={access.admin} />
      </nav>

      {/* Phones and tablets: the current page plus a button that opens the whole menu */}
      <div className="flex items-center gap-3 border-y border-line py-2 lg:hidden">
        <button
          type="button"
          onClick={() => drawer.current?.showModal()}
          aria-haspopup="dialog"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink transition-[background-color,transform] duration-100 active:scale-[.97] active:bg-surface-alt"
        >
          <Menu aria-hidden size={18} strokeWidth={1.5} />
          เมนู
        </button>
        {current && CurrentIcon ? (
          <p className="flex min-w-0 items-center gap-2 text-sm text-ink-muted">
            <CurrentIcon aria-hidden size={16} strokeWidth={1.5} className="shrink-0" />
            <span className="truncate">{access.admin && current.adminLabel ? current.adminLabel : current.label}</span>
          </p>
        ) : null}
      </div>

      <dialog
        ref={drawer}
        aria-label="เมนูระบบจัดการ"
        className="manage-drawer lg:hidden"
        // A tap on the backdrop lands on the dialog element itself
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-base font-semibold text-ink">เมนู</p>
            <button
              type="button"
              onClick={close}
              aria-label="ปิดเมนู"
              className="inline-flex size-10 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-alt hover:text-ink"
            >
              <X aria-hidden size={20} strokeWidth={1.5} />
            </button>
          </div>
          <nav aria-label="เมนูระบบจัดการ" className="flex-1 overflow-y-auto px-4 py-4">
            <NavGroups groups={groups} active={active} admin={access.admin} onNavigate={close} />
          </nav>
        </div>
      </dialog>
    </>
  );
}
