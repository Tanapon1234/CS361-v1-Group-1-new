'use client';

import { FileWarning, Paperclip, X } from 'lucide-react';
import { useId, useState } from 'react';

import type { ActionState } from '@/components/manage/action-form';
import { FileUpload, type FileInfo, type UploadStart } from '@/components/manage/file-upload';

/**
 * One entry row of the summary's entry list. While the sheet takes changes the evidence word in
 * the row is itself the button ("ไม่มีหลักฐาน · แนบ" or "แนบเพิ่ม"): it opens the uploader the
 * sheet uses, under the row. Otherwise the evidence word is plain text.
 */
export function SummaryEntryRow({
  title,
  sectionCode,
  detail,
  score,
  evidenceCount,
  startAction,
  finishAction,
}: {
  title: string;
  sectionCode: string;
  detail: string;
  score: string;
  evidenceCount: number;
  /** Server Actions, given only while files can still be attached */
  startAction?: (file: FileInfo) => Promise<UploadStart>;
  finishAction?: (token: string, checksum: string | null) => Promise<ActionState>;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const canAttach = !!startAction && !!finishAction;
  const none = evidenceCount === 0;

  return (
    <li className="border-t border-line-soft px-3 py-2.5 first:border-t-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
        <div className="min-w-0">
          <p className="truncate text-sm text-ink" title={title}>
            {title}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <span className="tabular-nums">{sectionCode}</span>
            <span className="truncate">{detail}</span>
            {canAttach ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((value) => !value)}
                className={`-my-1 inline-flex min-h-7 items-center gap-1 rounded-md px-1.5 font-semibold transition-colors ${
                  open
                    ? 'bg-ink/[0.06] text-ink'
                    : none
                      ? 'text-brand hover:bg-brand-soft'
                      : 'text-ink-muted hover:bg-ink/[0.04] hover:text-ink'
                }`}
              >
                {open ? (
                  <X aria-hidden size={12} strokeWidth={2} />
                ) : none ? (
                  <FileWarning aria-hidden size={12} strokeWidth={2} />
                ) : (
                  <Paperclip aria-hidden size={12} strokeWidth={2} />
                )}
                {open ? 'ปิด' : none ? 'ไม่มีหลักฐาน · แนบ' : `${evidenceCount} ไฟล์ · แนบเพิ่ม`}
              </button>
            ) : none ? (
              <span className="inline-flex items-center gap-1">
                <FileWarning aria-hidden size={12} strokeWidth={1.75} />
                ไม่มีหลักฐาน
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Paperclip aria-hidden size={12} strokeWidth={1.75} />
                {evidenceCount} ไฟล์
              </span>
            )}
          </p>
        </div>
        <p className="text-sm font-medium text-ink tabular-nums">{score}</p>
      </div>
      {open && startAction && finishAction ? (
        <div id={panelId} className="mt-2 rounded-lg bg-surface-alt p-3">
          <FileUpload
            accept="application/pdf,image/jpeg,image/png"
            start={startAction}
            finish={finishAction}
            submitLabel="แนบไฟล์"
          />
          <p className="mt-1.5 text-[11px] text-ink-muted">PDF, JPG หรือ PNG</p>
        </div>
      ) : null}
    </li>
  );
}
