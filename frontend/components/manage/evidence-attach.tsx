'use client';

import { Paperclip, X } from 'lucide-react';
import { useId, useState } from 'react';

import type { ActionState } from '@/components/manage/action-form';
import { FileUpload, type FileInfo, type UploadStart } from '@/components/manage/file-upload';

/**
 * "แนบหลักฐาน" on one entry row: opens the same uploader the sheet uses, under the row. Renders
 * two grid children (the button, then the uploader across the whole row), so the row must be a
 * grid. The page shows it only while the sheet still takes changes.
 */
export function EvidenceAttach({
  startAction,
  finishAction,
  hasFiles,
}: {
  /** Server Actions: startEvidenceUpload bound to the entry, and finishEvidenceUpload */
  startAction: (file: FileInfo) => Promise<UploadStart>;
  finishAction: (token: string, checksum: string | null) => Promise<ActionState>;
  hasFiles: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors ${
          open
            ? 'bg-ink/[0.05] text-ink'
            : hasFiles
              ? 'text-ink-muted hover:bg-ink/[0.04] hover:text-ink'
              : 'text-brand hover:bg-brand-soft'
        }`}
      >
        {open ? <X aria-hidden size={13} strokeWidth={2} /> : <Paperclip aria-hidden size={13} strokeWidth={2} />}
        {open ? 'ปิด' : hasFiles ? 'แนบเพิ่ม' : 'แนบหลักฐาน'}
      </button>
      {open ? (
        <div id={panelId} className="col-span-full mt-2 rounded-lg bg-surface-alt p-3">
          <FileUpload
            accept="application/pdf,image/jpeg,image/png"
            start={startAction}
            finish={finishAction}
            submitLabel="แนบไฟล์"
          />
          <p className="mt-1.5 text-[11px] text-ink-muted">PDF, JPG หรือ PNG</p>
        </div>
      ) : null}
    </>
  );
}
