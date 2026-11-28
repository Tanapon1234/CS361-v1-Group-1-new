'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Fired (bubbling) by ActionForm on its form after the action succeeds */
export const ACTION_SUCCESS_EVENT = 'action-success';

/**
 * A button that opens a form in a modal (native `<dialog>`: Esc, focus trap and the top layer
 * come with it). The modal also closes on its close button and a backdrop click, and on its own
 * once an ActionForm inside it succeeds. The content stays mounted while closed, so whatever was
 * typed survives closing and reopening.
 */
export function FormDialog({
  triggerLabel,
  triggerClassName,
  triggerAriaLabel,
  title,
  subtitle,
  mark,
  children,
}: {
  triggerLabel: ReactNode;
  triggerClassName: string;
  triggerAriaLabel?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  /** A small square before the title, for example the category code */
  mark?: ReactNode;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOn = useRef<EventTarget | null>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const done = () => dialog.close();
    dialog.addEventListener(ACTION_SUCCESS_EVENT, done);
    return () => dialog.removeEventListener(ACTION_SUCCESS_EVENT, done);
  }, []);

  function show() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    // the first field of the form, not the close button
    dialog.querySelector<HTMLElement>('form input:not([type="hidden"]), form select, form textarea')?.focus();
  }

  return (
    <>
      <button type="button" onClick={show} aria-label={triggerAriaLabel} aria-haspopup="dialog" className={triggerClassName}>
        {triggerLabel}
      </button>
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
        className="entry-dialog m-auto max-h-[calc(100dvh-1.5rem)] w-[min(44rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-left font-normal text-ink shadow-[0_24px_64px_-16px_rgb(0_0_0/0.3)]"
      >
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-center gap-3 border-b border-line-soft px-4 py-3 sm:px-6 sm:py-4">
            {mark ? (
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-semibold text-brand tabular-nums"
              >
                {mark}
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-base font-semibold text-ink">
                {title}
              </h2>
              {subtitle ? <p className="truncate text-xs text-ink-muted tabular-nums">{subtitle}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="ปิดหน้าต่าง"
              className="grid size-10 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-line-soft hover:text-ink"
            >
              <X aria-hidden size={18} strokeWidth={1.75} />
            </button>
          </div>
          <div className="entry-dialog-body overflow-y-auto overscroll-contain px-4 pt-5 sm:px-6">{children}</div>
        </div>
      </dialog>
    </>
  );
}
