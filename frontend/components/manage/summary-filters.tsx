'use client';

import { SlidersHorizontal } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { useState } from 'react';

import { inputClass } from '@/components/manage/ui';

/**
 * The summary page's filters as a GET form: the page reads them back from the URL, so a
 * filtered view can be linked and the back button works. Changing a select applies it at once;
 * the button stays for keyboards and for a browser without JavaScript.
 */
export function SummaryFilters({
  status,
  yearFrom,
  yearTo,
  category,
  round,
  years,
  categories,
}: {
  status: 'all' | 'approved';
  yearFrom?: number;
  yearTo?: number;
  category?: string;
  /** The round shown on top; kept while the new filters still include it */
  round?: number;
  /** Academic years that have a round, newest first */
  years: number[];
  categories: { code: string; name: string }[];
}) {
  const active = status !== 'all' || yearFrom !== undefined || yearTo !== undefined || category !== undefined;
  const selectClass = `${inputClass} min-h-10 cursor-pointer transition-colors hover:border-ink/30`;
  // On phones the filters fold behind one button; from sm up they are always shown
  const [open, setOpen] = useState(false);
  const summary = [
    status === 'approved' ? 'เฉพาะที่อนุมัติแล้ว' : 'ทุกใบ',
    yearFrom !== undefined || yearTo !== undefined ? `ปี ${yearFrom ?? '…'}–${yearTo ?? '…'}` : null,
    category ? `หมวด ${category}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="summary-filters"
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center gap-2 rounded-2xl border border-line bg-surface-alt px-4 text-left text-sm sm:hidden"
      >
        <SlidersHorizontal aria-hidden size={16} strokeWidth={1.75} className="text-ink-muted" />
        <span className="font-semibold text-ink">ตัวกรอง</span>
        <span className="truncate text-ink-muted">{summary}</span>
      </button>
      <Form
        id="summary-filters"
        action="/manage/summary"
        onChange={(event) => event.currentTarget.requestSubmit()}
        className={`${open ? 'mt-2 grid' : 'hidden'} grid-cols-2 items-end gap-3 rounded-2xl border border-line bg-surface-alt p-3 sm:mt-0 sm:grid sm:grid-cols-[repeat(4,minmax(0,1fr))_auto] sm:p-4`}
      >
        {round !== undefined ? <input type="hidden" name="round" value={round} /> : null}
        <label className="col-span-2 block text-sm sm:col-span-1">
          <span className="mb-1 block text-xs font-medium text-ink-muted">สถานะใบ</span>
          <select name="status" defaultValue={status} className={selectClass}>
            <option value="all">ทุกใบ</option>
            <option value="approved">เฉพาะที่อนุมัติแล้ว</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-ink-muted">ปีการศึกษา จาก</span>
          <select name="from" defaultValue={yearFrom ?? ''} className={selectClass}>
            <option value="">ไม่กำหนด</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-ink-muted">ถึง</span>
          <select name="to" defaultValue={yearTo ?? ''} className={selectClass}>
            <option value="">ไม่กำหนด</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block text-sm sm:col-span-1">
          <span className="mb-1 block text-xs font-medium text-ink-muted">หมวด</span>
          <select name="category" defaultValue={category ?? ''} className={selectClass}>
            <option value="">ทุกหมวด</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="col-span-2 flex items-center gap-3 sm:col-span-1">
          <button
            type="submit"
            className="inline-flex min-h-10 items-center rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:border-brand hover:text-brand"
          >
            กรอง
          </button>
          {active ? (
            <Link
              href={round !== undefined ? `/manage/summary?round=${round}` : '/manage/summary'}
              className="text-sm font-semibold text-ink-muted hover:text-brand"
            >
              ล้างตัวกรอง
            </Link>
          ) : null}
        </div>
      </Form>
    </div>
  );
}
