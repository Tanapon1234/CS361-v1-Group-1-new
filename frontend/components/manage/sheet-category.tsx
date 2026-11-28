'use client';

import { ChevronRight, Plus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { FormDialog } from '@/components/manage/form-dialog';
import { secondaryButtonClass } from '@/components/manage/ui';

/**
 * One rubric category of a sheet: a header row (number, name, line count, score bar against the
 * cap) that opens the category's lines, and a "เพิ่มรายการ" button on the header itself that opens
 * the add form in a modal (FormDialog). Once a line is added the modal closes and the row opens on
 * the new line.
 */
export function SheetCategory({
  code,
  name,
  count,
  pending,
  score,
  cap,
  share,
  note,
  addForm,
  children,
}: {
  code: string;
  name: string;
  count: number;
  /** Lines staff drafted that wait for the owner's confirmation */
  pending: number;
  /** Formatted capped score and cap */
  score: string;
  cap: string;
  /** Capped score as a share of the cap, 0–1 */
  share: number;
  /** A small line under the score, for example the raw score before the cap */
  note?: string;
  /** The add-a-line form; without it (sheet not editable) there is no add button */
  addForm?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  // A line was added: show the row with the new line
  const [seenCount, setSeenCount] = useState(count);
  if (count !== seenCount) {
    setSeenCount(count);
    if (count > seenCount) setOpen(true);
  }

  return (
    <li
      className={`rounded-xl border bg-surface transition-[border-color,box-shadow] duration-200 ${
        open ? 'border-ink/15 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(0_0_0/0.12)]' : 'border-line hover:border-ink/20'
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 p-3 sm:p-4 md:grid-cols-[minmax(0,1fr)_13rem_auto]">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className="group flex min-w-0 items-center gap-3 rounded-lg text-left"
        >
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-semibold text-brand tabular-nums"
          >
            {code}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1 font-semibold text-ink">
              <span className="truncate group-hover:underline group-hover:underline-offset-4">{name}</span>
              <ChevronRight
                aria-hidden
                size={16}
                strokeWidth={1.75}
                className={`shrink-0 text-ink-muted transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                  open ? 'rotate-90' : ''
                }`}
              />
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
              <span className="tabular-nums">{count === 0 ? 'ยังไม่มีรายการ' : `${count} รายการ`}</span>
              {pending > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-amber-800">
                  <span aria-hidden className="size-1.5 rounded-full bg-amber-500" />
                  รอคุณยืนยัน {pending}
                </span>
              ) : null}
            </span>
          </span>
        </button>

        <div className="col-span-2 row-start-2 md:col-span-1 md:row-start-1 md:col-start-2">
          <p className="flex items-baseline justify-between gap-2 tabular-nums">
            <span className="text-base font-semibold text-ink">{score}</span>
            <span className="text-xs text-ink-muted">เพดาน {cap}</span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line-soft">
            <div
              className={`meter-fill h-full rounded-full ${share >= 1 ? 'bg-emerald-600' : 'bg-ink'}`}
              style={{ width: `${Math.min(share, 1) * 100}%` }}
            />
          </div>
          {note ? <p className="mt-1 text-xs text-ink-muted">{note}</p> : null}
        </div>

        {addForm ? (
          <FormDialog
            triggerAriaLabel={`เพิ่มรายการในหมวด ${code} ${name}`}
            triggerClassName={`${secondaryButtonClass} col-start-2 row-start-1 md:col-start-3`}
            triggerLabel={
              <>
                <Plus aria-hidden size={16} strokeWidth={2} />
                <span className="hidden sm:inline">เพิ่มรายการ</span>
              </>
            }
            mark={code}
            title={`เพิ่มรายการในหมวด ${name}`}
            subtitle={`${count === 0 ? 'ยังไม่มีรายการในหมวดนี้' : `มีแล้ว ${count} รายการ`} · คะแนน ${score} / ${cap}`}
          >
            {addForm}
          </FormDialog>
        ) : null}
      </div>

      <div
        id={bodyId}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-4 border-t border-line-soft p-3 sm:p-4">
            {children}
          </div>
        </div>
      </div>
    </li>
  );
}
