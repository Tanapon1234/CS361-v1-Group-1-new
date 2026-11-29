'use client';

import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { inputClass } from '@/components/manage/ui';
import { WEEKDAYS, minutesOf, timeOf } from '@/lib/timetable';
import type { ScheduleSlot } from '@/types/backend';

type Row = { key: number; weekday: string; start: string; end: string; room: string };

let nextKey = 0;
const rowOf = (slot?: ScheduleSlot): Row => ({
  key: nextKey++,
  weekday: slot ? String(slot.weekday) : '1',
  start: slot?.start ?? '09:30',
  end: slot?.end ?? '11:00',
  room: slot?.room ?? '',
});

/** 07:00 to 21:00 every 15 minutes, 24-hour whatever the phone's locale; a stored time off
 * that grid stays selectable */
const TIMES = Array.from({ length: (21 - 7) * 4 + 1 }, (_, step) => timeOf(7 * 60 + step * 15));

function TimeOptions({ keep }: { keep: string }) {
  const times = TIMES.includes(keep) ? TIMES : [...TIMES, keep].sort();
  return times.map((time) => (
    <option key={time} value={time}>
      {time}
    </option>
  ));
}

/**
 * The weekly slots of a course, sent as one hidden `schedule_json` field. Rows can be added
 * and removed; an end time not after its start time blocks the submit on that input.
 */
export function ScheduleFields({ schedule = [] }: { schedule?: ScheduleSlot[] }) {
  const [rows, setRows] = useState<Row[]>(() => schedule.map(rowOf));
  const wrapRef = useRef<HTMLFieldSetElement>(null);

  // the form's reset (after a successful add) empties the list again
  useEffect(() => {
    const form = wrapRef.current?.closest('form');
    if (!form) return;
    const reset = () => setRows(schedule.map(rowOf));
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [schedule]);

  function change(key: number, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  const value = JSON.stringify(
    rows.map((row) => ({
      weekday: Number(row.weekday),
      start: row.start,
      end: row.end,
      room: row.room.trim() || null,
    })),
  );

  return (
    <fieldset ref={wrapRef} className="col-span-2 sm:col-span-4">
      <legend className="mb-1.5 text-sm font-medium text-ink">วันและเวลาเรียน</legend>
      <input type="hidden" name="schedule_json" value={value} />
      {rows.length === 0 ? (
        <p className="mb-2 text-xs text-ink-muted">ยังไม่มีเวลาเรียน ใส่เพื่อให้วิชานี้ขึ้นในตารางสอน</p>
      ) : (
        <ul className="mb-2 space-y-2">
          {rows.map((row, index) => {
            const backwards = row.start && row.end && minutesOf(row.end) <= minutesOf(row.start);
            return (
              <li
                key={row.key}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-2 rounded-lg border border-line-soft p-2 sm:grid-cols-[8rem_7rem_7rem_minmax(0,1fr)_2.5rem] sm:border-0 sm:p-0"
              >
                <select
                  aria-label={`วันของเวลาเรียนที่ ${index + 1}`}
                  value={row.weekday}
                  onChange={(event) => change(row.key, { weekday: event.target.value })}
                  className={`${inputClass} col-span-2 sm:col-span-1`}
                >
                  {Object.entries(WEEKDAYS).map(([day, label]) => (
                    <option key={day} value={day}>
                      {label.long}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  aria-label={`ลบเวลาเรียนที่ ${index + 1}`}
                  className="col-start-3 row-start-1 grid size-10 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-line-soft hover:text-brand sm:col-start-5"
                >
                  <X aria-hidden size={16} strokeWidth={1.75} />
                </button>
                <select
                  aria-label={`เริ่ม (เวลาเรียนที่ ${index + 1})`}
                  value={row.start}
                  onChange={(event) => change(row.key, { start: event.target.value })}
                  className={`${inputClass} tabular-nums sm:col-start-2 sm:row-start-1`}
                >
                  <TimeOptions keep={row.start} />
                </select>
                <select
                  aria-label={`ถึง (เวลาเรียนที่ ${index + 1})`}
                  aria-invalid={backwards || undefined}
                  value={row.end}
                  ref={(input) => input?.setCustomValidity(backwards ? 'เวลาเลิกต้องหลังเวลาเริ่ม' : '')}
                  onChange={(event) => change(row.key, { end: event.target.value })}
                  className={`${inputClass} tabular-nums sm:col-start-3 sm:row-start-1`}
                >
                  <TimeOptions keep={row.end} />
                </select>
                <input
                  maxLength={100}
                  placeholder="ห้อง (เว้นว่างได้)"
                  aria-label={`ห้องเรียน (เวลาเรียนที่ ${index + 1})`}
                  value={row.room}
                  onChange={(event) => change(row.key, { room: event.target.value })}
                  className={`${inputClass} col-span-3 sm:col-span-1 sm:col-start-4 sm:row-start-1`}
                />
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setRows((current) => [...current, rowOf()])}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft sm:min-h-8"
      >
        <Plus aria-hidden size={16} strokeWidth={1.75} />
        เพิ่มเวลาเรียน
      </button>
    </fieldset>
  );
}
