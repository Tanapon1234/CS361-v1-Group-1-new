'use client';

import { ChevronRight, Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { secondaryButtonClass } from '@/components/manage/ui';

/**
 * One rubric category of a sheet: a header row (number, name, line count, score bar against the
 * cap) that opens the category's lines, and a "เพิ่มรายการ" button on the header itself that opens
 * the add form in a modal. The form stays mounted while the modal is closed, so whatever was typed
 * survives closing and reopening; once a line is added (the count goes up) the modal closes and
 * the row opens on the new line.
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOn = useRef<EventTarget | null>(null);
  const bodyId = useId();
  const titleId = useId();

  // A line was added: close the modal and show the row with the new line
  const [seenCount, setSeenCount] = useState(count);
  if (count !== seenCount) {
    setSeenCount(count);
    if (count > seenCount) setOpen(true);
  }
  const lastCount = useRef(count);
  useEffect(() => {
    if (count > lastCount.current) dialogRef.current?.close();
    lastCount.current = count;
  }, [count]);

  function startAdding() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    // the first choice of the form, not the close button
    dialog.querySelector<HTMLElement>('form input:not([type="hidden"]), form select, form textarea')?.focus();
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
          <button
            type="button"
            onClick={startAdding}
            aria-label={`เพิ่มรายการในหมวด ${code} ${name}`}
            className={`${secondaryButtonClass} col-start-2 row-start-1 md:col-start-3`}
          >
            <Plus aria-hidden size={16} strokeWidth={2} />
            <span className="hidden sm:inline">เพิ่มรายการ</span>
          </button>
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

      {addForm ? (
        <dialog
          ref={dialogRef}
          aria-labelledby={titleId}
          onPointerDown={(event) => {
            pressedOn.current = event.target;
          }}
          onClick={(event) => {
            // a click on the backdrop (the dialog itself, outside its panel) closes it; a drag
            // that started inside the form and ended outside does not
            if (event.target === event.currentTarget && pressedOn.current === event.currentTarget) {
              event.currentTarget.close();
            }
          }}
          className="entry-dialog m-auto max-h-[calc(100dvh-1.5rem)] w-[min(44rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-[0_24px_64px_-16px_rgb(0_0_0/0.3)]"
        >
          <div className="flex max-h-[inherit] flex-col">
            <div className="flex items-center gap-3 border-b border-line-soft px-4 py-3 sm:px-6 sm:py-4">
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-semibold text-brand tabular-nums"
              >
                {code}
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-base font-semibold text-ink">
                  เพิ่มรายการในหมวด {name}
                </h2>
                <p className="text-xs text-ink-muted tabular-nums">
                  {count === 0 ? 'ยังไม่มีรายการในหมวดนี้' : `มีแล้ว ${count} รายการ`} · คะแนน {score} / {cap}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="ปิดหน้าต่างเพิ่มรายการ"
                className="grid size-10 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-line-soft hover:text-ink"
              >
                <X aria-hidden size={18} strokeWidth={1.75} />
              </button>
            </div>
            <div className="entry-dialog-body overflow-y-auto overscroll-contain px-4 pt-5 sm:px-6">{addForm}</div>
          </div>
        </dialog>
      ) : null}
    </li>
  );
}
