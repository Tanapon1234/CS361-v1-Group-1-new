'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

import { inputClass } from '@/components/manage/ui';

/**
 * A checker's own marks on a sheet: per line, passed or not and a note. They are kept in this
 * browser only (localStorage), nothing goes to the backend. They gate the approve button (a line
 * that did not pass means the sheet goes back) and can fill the return reason.
 */
export type Verdict = 'pass' | 'fail';
type Mark = { verdict: Verdict | null; note: string };
type Marks = Record<string, Mark>;

const CHANGE_EVENT = 'cs361:review-marks';
const keyOf = (sheetId: string) => `cs361:review-marks:${sheetId}`;

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** The raw stored text: a string, so the snapshot stays the same between renders */
function useStored(sheetId: string): string {
  return useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(keyOf(sheetId)) ?? '{}',
    () => '{}',
  );
}

function parse(text: string): Marks {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Marks) : {};
  } catch {
    return {};
  }
}

function save(sheetId: string, entryId: string, mark: Mark) {
  const marks = parse(window.localStorage.getItem(keyOf(sheetId)) ?? '{}');
  if (!mark.verdict && !mark.note.trim()) delete marks[entryId];
  else marks[entryId] = mark;
  window.localStorage.setItem(keyOf(sheetId), JSON.stringify(marks));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** On one line: ผ่าน / ไม่ผ่าน and a note */
export function ReviewMark({ sheetId, entryId }: { sheetId: string; entryId: string }) {
  const mark: Mark = parse(useStored(sheetId))[entryId] ?? { verdict: null, note: '' };
  const choice = (verdict: Verdict, label: string) => {
    const on = mark.verdict === verdict;
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => save(sheetId, entryId, { ...mark, verdict: on ? null : verdict })}
        className={`min-h-9 rounded-lg border px-3 text-sm transition-colors duration-150 ${
          on
            ? verdict === 'pass'
              ? 'border-ink bg-ink text-white'
              : 'border-brand bg-brand text-white'
            : 'border-line bg-surface text-ink-muted hover:border-ink-muted hover:text-ink'
        }`}
      >
        {label}
      </button>
    );
  };
  return (
    <div className="mt-3 space-y-2 border-t border-line-soft pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-muted">ผลการตรวจ</span>
        {choice('pass', 'ผ่าน')}
        {choice('fail', 'ไม่ผ่าน')}
      </div>
      <textarea
        aria-label="หมายเหตุการตรวจข้อนี้"
        placeholder={mark.verdict === 'fail' ? 'ไม่ผ่านเพราะอะไร ต้องแก้อะไร' : 'หมายเหตุ (ถ้ามี)'}
        rows={mark.note || mark.verdict === 'fail' ? 2 : 1}
        maxLength={500}
        value={mark.note}
        onChange={(event) => save(sheetId, entryId, { ...mark, note: event.target.value })}
        className={inputClass}
      />
      <p className="text-xs text-ink-muted">บันทึกไว้ในเบราว์เซอร์นี้เท่านั้น ใช้กันลืมและเติมเหตุผลตอนตีกลับ</p>
    </div>
  );
}

/** The approve form: closed while any line is marked ไม่ผ่าน */
export function ApproveGate({ sheetId, children }: { sheetId: string; children: ReactNode }) {
  const marks = parse(useStored(sheetId));
  const failed = Object.values(marks).filter((mark) => mark.verdict === 'fail').length;
  return (
    <>
      {failed > 0 ? (
        <p className="mt-3 text-sm text-brand" role="alert">
          มีรายการที่ไม่ผ่าน {failed} ข้อ รับรองไม่ได้ ต้องตีกลับให้เจ้าของแก้
        </p>
      ) : null}
      <fieldset disabled={failed > 0} className="min-w-0 disabled:opacity-60">
        {children}
      </fieldset>
    </>
  );
}

/**
 * Inside the return form: fills its comment box with the notes written on each line, the ones
 * that did not pass first. The checker presses it; nothing is filled on its own.
 */
export function FillReturnNotes({ sheetId, lines }: { sheetId: string; lines: { id: string; label: string }[] }) {
  const marks = parse(useStored(sheetId));
  const order = [
    ...lines.filter((l) => marks[l.id]?.verdict === 'fail'),
    ...lines.filter((l) => marks[l.id]?.verdict !== 'fail'),
  ];
  const text = order
    .filter((line) => marks[line.id]?.verdict === 'fail' || marks[line.id]?.note.trim())
    .map((line) => {
      const mark = marks[line.id];
      const head = mark.verdict === 'fail' ? 'ไม่ผ่าน' : mark.verdict === 'pass' ? 'ผ่าน' : 'หมายเหตุ';
      return `- [${head}] ${line.label}${mark.note.trim() ? `: ${mark.note.trim()}` : ''}`;
    })
    .join('\n');
  if (!text) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        const box = event.currentTarget.form?.elements.namedItem('comment');
        if (box instanceof HTMLTextAreaElement) {
          box.value = box.value.trim() ? `${box.value.trim()}\n${text}` : text;
          box.focus();
        }
      }}
      className="text-sm text-ink underline underline-offset-2 hover:text-brand"
    >
      ใส่หมายเหตุจากรายการที่ตรวจ
    </button>
  );
}
