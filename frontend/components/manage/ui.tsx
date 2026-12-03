import { CountBadge } from '@/components/manage/count-badge';
import {
  BadgeCheck,
  ClipboardList,
  Landmark,
  PencilLine,
  Send,
  Undo2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { SUBMISSION_STATUS_LABEL } from '@/lib/backend/labels';
import type { SubmissionStatus } from '@/types/backend';

/**
 * Building blocks for the /manage pages. Same tokens as the public site
 * (brand red, ink, line) so both areas look like one product.
 */

export const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/60 focus:border-brand focus:outline-none disabled:bg-surface-alt disabled:text-ink-muted';

export const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 sm:min-h-0 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-brand-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60';

export const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 sm:min-h-0 text-sm font-semibold text-ink transition-[color,background-color,border-color,transform] duration-150 hover:border-brand hover:text-brand active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60';

export const dangerButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-brand/30 bg-surface px-3 py-1.5 sm:min-h-0 text-sm font-semibold text-brand transition-[background-color,transform] duration-150 hover:bg-brand-soft active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60';

export const linkClass = 'font-semibold text-brand hover:underline';

/** A list row that tints on hover, the tint running a little past the text on both sides */
export const rowHoverClass =
  'relative isolate before:pointer-events-none before:absolute before:inset-y-1 before:-inset-x-3 before:-z-10 before:rounded-xl before:transition-colors before:duration-150 hover:before:bg-line-soft/70';
/** A link that is the main tap target of a list row: 40px tall on phone widths */
export const rowLinkClass = `${linkClass} inline-flex min-h-10 items-center sm:min-h-0`;

export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8">
      {back ? (
        <Link href={back.href} className="mb-3 inline-block text-sm font-medium text-ink-muted hover:text-brand">
          ← {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          {description ? <p className="mt-2 text-sm text-ink-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="border-t border-line pt-5 sm:pt-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {description ? <p className="mt-1 text-xs text-ink-muted">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** URL-driven overlay: open/closed comes from the page's own searchParams, `closeHref` is a
 * plain Link back to the URL without them. No client JS needed. */
export function Modal({
  title,
  closeHref,
  children,
}: {
  title: ReactNode;
  closeHref: string;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-xl rounded-xl border border-line bg-surface p-5 shadow-lg sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <Link href={closeHref} aria-label="ปิด" className="text-ink-muted hover:text-brand">
            ✕
          </Link>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1 block font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-ink-muted">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="h-4 w-4 rounded border-line accent-brand"
      />
      {label}
    </label>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error' | 'success';
  children: ReactNode;
}) {
  const tones = {
    info: 'border-line bg-surface-alt text-ink-muted',
    error: 'border-brand/30 bg-brand-soft text-brand',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">
      {children}
    </p>
  );
}

/** Icon and pill colours per sheet status */
const STATUS_LOOK: Record<SubmissionStatus, { icon: LucideIcon; tone: string }> = {
  draft: { icon: PencilLine, tone: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20' },
  submitted: { icon: Send, tone: 'bg-sky-50 text-sky-800 ring-sky-600/20' },
  assessing: { icon: ClipboardList, tone: 'bg-amber-50 text-amber-800 ring-amber-600/25' },
  dept_review: { icon: Users, tone: 'bg-violet-50 text-violet-800 ring-violet-600/20' },
  returned: { icon: Undo2, tone: 'bg-red-50 text-red-700 ring-red-600/20' },
  dept_approved: { icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20' },
  sent_to_faculty: { icon: Landmark, tone: 'bg-emerald-50 text-emerald-900 ring-emerald-700/25' },
};

/** A sheet's status as a small pill: line icon plus word, the word carries the meaning */
export function StatusBadge({ status }: { status: SubmissionStatus }) {
  const { icon: Icon, tone } = STATUS_LOOK[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${tone}`}
    >
      <Icon aria-hidden size={14} strokeWidth={1.75} className="shrink-0" />
      {SUBMISSION_STATUS_LABEL[status]}
    </span>
  );
}

export function Badge({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
        className || 'border-line bg-surface-alt text-ink-muted'
      }`}
    >
      {children}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="border-l-2 border-line py-0.5 pl-4">
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

/** Horizontal scroll on small screens instead of squeezing columns */
export function Table({ head, children, foot }: { head: ReactNode[]; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="overflow-x-auto border-y border-line">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-line text-xs font-medium text-ink-muted">
          <tr>
            {head.map((cell, index) => (
              <th key={index} scope="col" className="px-3 py-2.5">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft [&>tr]:transition-colors [&>tr]:duration-150 [&>tr:hover]:bg-line-soft/50">
          {children}
        </tbody>
        {foot ? <tfoot className="border-t border-line font-semibold text-ink">{foot}</tfoot> : null}
      </table>
    </div>
  );
}

export function Td({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 align-top tabular-nums ${className}`}>{children}</td>;
}

export function Tabs({
  items,
  current,
}: {
  items: { href: string; label: string; badge?: { count: number; label: string } }[];
  current: string;
}) {
  return (
    <nav aria-label="แท็บ" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.href === current ? 'page' : undefined}
          className={`inline-flex items-center gap-1.5 ${
            item.href === current
              ? '-mb-px border-b-2 border-brand px-4 py-2 text-sm font-semibold whitespace-nowrap text-brand'
              : 'px-4 py-2 text-sm font-medium whitespace-nowrap text-ink-muted hover:text-brand'
          }`}
        >
          {item.label}
          {item.badge && item.badge.count > 0 ? <CountBadge {...item.badge} /> : null}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({
  total,
  limit,
  offset,
  hrefFor,
}: {
  total: number;
  limit: number;
  offset: number;
  hrefFor: (offset: number) => string;
}) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.ceil(total / limit);
  return (
    <nav aria-label="เปลี่ยนหน้า" className="mt-4 flex items-center justify-between text-sm">
      <span className="text-ink-muted">
        หน้า {page} / {pages} (ทั้งหมด {total} รายการ)
      </span>
      <span className="flex gap-2">
        {offset > 0 ? (
          <Link className={secondaryButtonClass} href={hrefFor(Math.max(offset - limit, 0))}>
            ก่อนหน้า
          </Link>
        ) : null}
        {offset + limit < total ? (
          <Link className={secondaryButtonClass} href={hrefFor(offset + limit)}>
            ถัดไป
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

/** Builds `/path?a=1&b=2`, skipping empty values */
export function withQuery(path: string, query: Record<string, string | number | undefined | null>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/** First value of a search param */
export function param(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function intParam(value: string | string[] | undefined): number | undefined {
  const parsed = Number.parseInt(param(value) ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
