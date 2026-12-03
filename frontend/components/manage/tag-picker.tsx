'use client';

import { PencilLine, Plus, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ActionForm, type FormAction } from '@/components/manage/action-form';
import { ACTION_SUCCESS_EVENT } from '@/components/manage/form-dialog';
import { inputClass, secondaryButtonClass } from '@/components/manage/ui';

type Option = { id: number; label: string };

/**
 * What a lecturer picked from a shared list (research interests, expertise), read as the picks
 * alone. Editing opens the whole list with a filter. Every box is in the form even while the
 * filter hides it, so a save sends the full set. The list closes again once the save succeeds.
 * It renders the whole section, so the edit button sits at the section's top right.
 */
export function TagPicker({
  title,
  description,
  name,
  options,
  chosen,
  action,
  editable,
  noun,
  look = 'chips',
}: {
  title: string;
  description?: ReactNode;
  /** The form field each ticked id is sent as */
  name: string;
  options: Option[];
  chosen: number[];
  action: FormAction;
  editable: boolean;
  /** What one option is called, e.g. "หัวข้อ" */
  noun: string;
  /** chips for short names, lines for sentences */
  look?: 'chips' | 'lines';
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(chosen));
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // The form only exists while the list is open, so listen again each time it opens
  useEffect(() => {
    const element = ref.current;
    if (!open || !element) return;
    const done = () => setOpen(false);
    element.addEventListener(ACTION_SUCCESS_EVENT, done);
    return () => element.removeEventListener(ACTION_SUCCESS_EVENT, done);
  }, [open]);

  function start() {
    setPicked(new Set(chosen));
    setQuery('');
    setOpen(true);
  }

  function toggle(id: number, on: boolean) {
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const saved = options.filter((option) => chosen.includes(option.id));
  const needle = query.trim().toLowerCase();

  const view =
    saved.length === 0 ? (
      <p className="text-sm text-ink-muted">ยังไม่ได้เลือก{noun}</p>
    ) : look === 'chips' ? (
      <ul className="flex flex-wrap gap-2">
        {saved.map((option) => (
          <li key={option.id} className="rounded-md border border-line px-2.5 py-1 text-sm text-ink">
            {option.label}
          </li>
        ))}
      </ul>
    ) : (
      <ul className="divide-y divide-line-soft border-y border-line-soft">
        {saved.map((option) => (
          <li key={option.id} className="py-2.5 text-sm leading-relaxed text-ink">
            {option.label}
          </li>
        ))}
      </ul>
    );

  const editButton =
    editable && !open ? (
      <button type="button" onClick={start} className={`${secondaryButtonClass} shrink-0`}>
        {saved.length === 0 ? (
          <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
        ) : (
          <PencilLine aria-hidden className="h-4 w-4" strokeWidth={1.5} />
        )}
        {saved.length === 0 ? `เลือก${noun}` : `แก้ไข${noun}`}
      </button>
    ) : null;

  return (
    // Section's look, but the header never wraps: the edit button keeps the top right on a phone too
    <section className="border-t border-line pt-5 sm:pt-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {description ? <p className="mt-1 text-xs text-ink-muted">{description}</p> : null}
        </div>
        {editButton}
      </div>
      {!open ? (
        view
      ) : (
        <div ref={ref}>
          <ActionForm action={action} className="space-y-3">
            <label className="relative block">
              <span className="sr-only">ค้นหา{noun}</span>
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.5}
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`ค้นหา${noun}`}
                className={`${inputClass} pl-9`}
              />
            </label>
            <div className="flex items-center justify-between gap-3 text-sm">
              <p className="text-ink-muted tabular-nums" aria-live="polite">
                เลือก {picked.size} จาก {options.length}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-1 text-ink-muted transition-colors hover:bg-line-soft hover:text-ink"
              >
                ยกเลิก
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto overscroll-contain rounded-lg border border-line">
              <div className={`grid p-1 ${look === 'chips' ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'}`}>
                {options.map((option) => {
                  const on = picked.has(option.id);
                  return (
                    <label
                      key={option.id}
                      hidden={needle !== '' && !option.label.toLowerCase().includes(needle)}
                      className="flex min-h-10 cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-surface-alt"
                    >
                      <input
                        type="checkbox"
                        name={name}
                        value={option.id}
                        checked={on}
                        onChange={(event) => toggle(option.id, event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                      />
                      <span className={on ? 'text-ink' : 'text-ink-muted'}>{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </ActionForm>
        </div>
      )}
    </section>
  );
}
