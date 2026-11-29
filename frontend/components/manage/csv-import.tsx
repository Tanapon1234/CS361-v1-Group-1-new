'use client';

import { AlertCircle, Check, Download, FileUp, Minus } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';

import { ACTION_SUCCESS_EVENT } from '@/components/manage/form-dialog';
import { buttonClass, secondaryButtonClass } from '@/components/manage/ui';
import {
  planDepartmentOfferings,
  planEntries,
  planOfferings,
  type DepartmentOfferingBody,
  type EntryBody,
  type FileOwner,
  type ImportOutcome,
  type ImportPlan,
  type ImportRow,
  type OfferingBody,
  type RowState,
} from '@/lib/import-rows';
import type { Entry, RubricForm, TeachingOffering } from '@/types/backend';

type Source =
  | {
      kind: 'offerings';
      existing: TeachingOffering[];
      action: (rows: { line: number; body: OfferingBody }[]) => Promise<ImportOutcome[]>;
    }
  | {
      kind: 'department';
      lecturers: { lecturer_id: string; name_th: string; email: string }[];
      existing: TeachingOffering[];
      action: (rows: { line: number; body: DepartmentOfferingBody }[]) => Promise<ImportOutcome[]>;
    }
  | {
      kind: 'entries';
      form: RubricForm;
      existing: Entry[];
      action: (rows: { line: number; body: EntryBody }[]) => Promise<ImportOutcome[]>;
    };

const STATE_TEXT: Record<RowState, string> = {
  ready: 'พร้อมนำเข้า',
  exists: 'มีอยู่แล้ว',
  skip: 'ข้าม',
  error: 'มีปัญหา',
};

function StateIcon({ state }: { state: RowState }) {
  const props = { 'aria-hidden': true, className: 'mt-0.5 h-4 w-4 shrink-0', strokeWidth: 1.75 } as const;
  if (state === 'ready') return <Check {...props} className={`${props.className} text-ink`} />;
  if (state === 'error') return <AlertCircle {...props} className={`${props.className} text-brand`} />;
  return <Minus {...props} className={`${props.className} text-ink-muted`} />;
}

/**
 * Import from CSV, in three steps inside a FormDialog: pick a file, read the preview of every row
 * (nothing is sent yet), then confirm to create the ready rows and see each row's result.
 */
export function CsvImport({
  source,
  owner,
  columns,
  templateHref,
  noun,
}: {
  source: Source;
  /** The lecturer the rows go to; a file exported for someone else is refused */
  owner: FileOwner;
  /** The columns, as the hint under the file button lists them */
  columns: string;
  templateHref: string;
  /** What one row is, e.g. "รายวิชา" */
  noun: string;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPlan<OfferingBody | EntryBody> | null>(null);
  const [outcomes, setOutcomes] = useState<ImportOutcome[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setFileName(null);
    setPreview(null);
    setOutcomes(null);
    setFailure(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function read(file: File) {
    reset();
    setFileName(file.name);
    const text = await file.text();
    setPreview(
      source.kind === 'offerings'
        ? planOfferings(text, source.existing, owner)
        : source.kind === 'department'
          ? planDepartmentOfferings(text, source.lecturers, source.existing, owner)
          : planEntries(text, source.form, source.existing, owner),
    );
  }

  const ready = (preview?.rows ?? []).filter(
    (row): row is ImportRow<OfferingBody | EntryBody> & { body: OfferingBody | EntryBody } =>
      row.state === 'ready' && row.body !== null,
  );
  const counts = (['ready', 'exists', 'skip', 'error'] as RowState[])
    .map((state) => [state, preview?.rows.filter((row) => row.state === state).length ?? 0] as const)
    .filter(([, count]) => count > 0);

  function confirm() {
    setFailure(null);
    startTransition(async () => {
      try {
        const rows = ready.map((row) => ({ line: row.line, body: row.body }));
        const result =
          source.kind === 'offerings'
            ? await source.action(rows as { line: number; body: OfferingBody }[])
            : source.kind === 'department'
              ? await source.action(rows as { line: number; body: DepartmentOfferingBody }[])
              : await source.action(rows as { line: number; body: EntryBody }[]);
        setOutcomes(result);
      } catch {
        setFailure('นำเข้าไม่สำเร็จ เชื่อมต่อระบบไม่ได้ แถวที่เพิ่มไปแล้วยังอยู่ ลองเปิดหน้านี้ใหม่เพื่อตรวจ');
      }
    });
  }

  function done() {
    rootRef.current?.dispatchEvent(new CustomEvent(ACTION_SUCCESS_EVENT, { bubbles: true }));
    reset();
  }

  const added = outcomes?.filter((o) => o.ok).length ?? 0;
  const failed = outcomes?.filter((o) => !o.ok) ?? [];
  const labelOf = new Map(preview?.rows.map((row) => [row.line, row.label]));

  return (
    <div ref={rootRef} className="space-y-5 pb-5">
      {outcomes ? (
        <div className="space-y-3 text-sm" role="status">
          <p className="font-medium text-ink">
            นำเข้าแล้ว {added} {noun}
            {failed.length > 0 ? ` · ไม่สำเร็จ ${failed.length}` : ''}
          </p>
          {failed.length > 0 ? (
            <ul className="divide-y divide-line-soft rounded-lg border border-line">
              {failed.map((outcome) => (
                <li key={outcome.line} className="flex gap-3 px-3 py-2.5">
                  <span className="w-12 shrink-0 text-ink-muted tabular-nums">แถว {outcome.line}</span>
                  <span className="min-w-0">
                    <span className="block text-ink">{labelOf.get(outcome.line)}</span>
                    <span className="block text-brand">{outcome.message}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div data-submit-row className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={done} className={buttonClass}>
              เสร็จ
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <label
                className={`${secondaryButtonClass} cursor-pointer has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-brand`}
              >
                <FileUp aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                {fileName ? 'เลือกไฟล์อื่น' : 'เลือกไฟล์ CSV'}
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void read(file);
                  }}
                />
              </label>
              {fileName ? <span className="min-w-0 truncate text-ink">{fileName}</span> : null}
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              คอลัมน์: {columns} แถวบนสุดที่ขึ้นต้นด้วย # บอกว่าเป็นไฟล์ของอาจารย์คนไหน ไฟล์ของอาจารย์คนอื่นนำเข้าที่นี่ไม่ได้ ใช้ไฟล์ที่ export
              จากหน้านี้แก้แล้วนำเข้าได้เลย{' '}
              <a href={templateHref} className="inline-flex items-center gap-1 text-ink underline hover:text-brand">
                <Download aria-hidden className="h-3 w-3" strokeWidth={1.75} />
                ไฟล์ตัวอย่าง
              </a>
            </p>
          </div>

          {preview?.wrongOwner ? (
            <p className="text-sm text-brand" role="alert">
              {preview.fileOwner?.kind === 'department'
                ? `ไฟล์นี้เป็นไฟล์ทั้งสาขา (${preview.fileOwner.name}) ใช้ปุ่ม Import ทั้งสาขา ในหน้ารายวิชาที่สอน`
                : owner.kind === 'department'
                  ? `ไฟล์นี้เป็นของ ${preview.fileOwner?.name} คนเดียว ไม่ใช่ไฟล์ทั้งสาขา ใช้ Export ทั้งสาขา แล้วใส่วิชาลงในไฟล์นั้น หรือเพิ่มคอลัมน์ อีเมลอาจารย์`
                  : `ไฟล์นี้เป็นของ ${preview.fileOwner?.name} ไม่ใช่ของ ${owner.name} จึงนำเข้าที่นี่ไม่ได้ ถ้าจะใส่ให้ ${preview.fileOwner?.name} ให้เปิดหน้าของอาจารย์คนนั้นแล้วนำเข้าที่นั่น`}
            </p>
          ) : preview && preview.missing.length > 0 ? (
            <p className="text-sm text-brand" role="alert">
              ไฟล์นี้ไม่มีคอลัมน์ {preview.missing.join(', ')} ตรวจหัวคอลัมน์ในบรรทัดแรก
            </p>
          ) : preview && preview.rows.length === 0 ? (
            <p className="text-sm text-ink-muted">ไฟล์นี้ไม่มีแถวข้อมูล</p>
          ) : preview ? (
            <div className="space-y-3">
              <div className="space-y-1" aria-live="polite">
                <p className="text-sm text-ink">
                  {counts.map(([state, count]) => `${STATE_TEXT[state]} ${count}`).join(' · ')}
                </p>
                <p className="text-xs text-ink-muted">
                  {preview.fileOwner
                    ? `ไฟล์ของ ${preview.fileOwner.name}`
                    : `ไฟล์นี้ไม่ได้ระบุว่าเป็นของใคร จะนำเข้าเป็นของ ${owner.name}`}
                </p>
              </div>
              <ol className="max-h-[50vh] divide-y divide-line-soft overflow-y-auto overscroll-contain rounded-lg border border-line">
                {preview.rows.map((row) => (
                  <li key={row.line} className="flex gap-3 px-3 py-2.5 text-sm">
                    <StateIcon state={row.state} />
                    <div className="min-w-0 flex-1">
                      <p className={row.state === 'ready' || row.state === 'error' ? 'text-ink' : 'text-ink-muted'}>
                        {row.label}
                        {row.detail ? <span className="text-ink-muted"> · {row.detail}</span> : null}
                      </p>
                      {row.note ? (
                        <p className={`mt-0.5 text-xs ${row.state === 'error' ? 'text-brand' : 'text-ink-muted'}`}>
                          {row.note}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-xs text-ink-muted tabular-nums">แถว {row.line}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {failure ? (
            <p className="text-sm text-brand" role="alert">
              {failure}
            </p>
          ) : null}

          {preview && !preview.wrongOwner ? (
            <div data-submit-row className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={confirm} disabled={pending || ready.length === 0} className={buttonClass}>
                {pending ? 'กำลังนำเข้า…' : `ยืนยันนำเข้า ${ready.length} ${noun}`}
              </button>
              <span className="text-xs text-ink-muted">แถวที่มีอยู่แล้ว ข้าม หรือมีปัญหา จะไม่ถูกนำเข้า</span>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
