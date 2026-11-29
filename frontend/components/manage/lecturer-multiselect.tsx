'use client';

import { Search } from 'lucide-react';
import { useId, useState } from 'react';

import { inputClass } from '@/components/manage/ui';

/**
 * Lecturers as a checklist with a name filter. A ticked lecturer stays in the form even when the
 * filter hides their row, so filtering never drops a selection. Ticked ids are sent in list order.
 */
export function LecturerMultiSelect({
  name,
  lecturers,
  defaultValue = [],
}: {
  name: string;
  lecturers: { lecturer_id: string; name_th: string }[];
  defaultValue?: string[];
}) {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set(defaultValue));
  const needle = query.trim();

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <label htmlFor={inputId} className="sr-only">
          ค้นหาชื่ออาจารย์
        </label>
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
          strokeWidth={1.5}
        />
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ค้นหาชื่ออาจารย์"
          className={`${inputClass} pl-9`}
        />
      </div>
      <p className="text-xs text-ink-muted tabular-nums" aria-live="polite">
        เลือก {selected.size} คน
        {selected.size > 0
          ? `: ${lecturers
              .filter((lecturer) => selected.has(lecturer.lecturer_id))
              .map((lecturer) => lecturer.name_th)
              .join(', ')}`
          : ''}
      </p>
      <div className="max-h-56 overflow-y-auto overscroll-contain rounded-lg border border-line p-1">
        <div className="grid sm:grid-cols-2">
          {lecturers.map((lecturer) => {
            const on = selected.has(lecturer.lecturer_id);
            return (
              <label
                key={lecturer.lecturer_id}
                hidden={needle !== '' && !on && !lecturer.name_th.includes(needle)}
                className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-surface-alt"
              >
                <input
                  type="checkbox"
                  name={name}
                  value={lecturer.lecturer_id}
                  checked={on}
                  onChange={(event) => toggle(lecturer.lecturer_id, event.target.checked)}
                  className="h-4 w-4 shrink-0 accent-brand"
                />
                <span className={on ? 'text-ink' : 'text-ink-muted'}>{lecturer.name_th}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
