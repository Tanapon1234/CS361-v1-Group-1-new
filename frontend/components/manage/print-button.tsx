'use client';

import { Printer } from 'lucide-react';

import { buttonClass } from '@/components/manage/ui';

/** Opens the browser's print dialog, where "Save as PDF" makes the file */
export function PrintButton({ label = 'พิมพ์ / บันทึกเป็น PDF' }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass}>
      <Printer aria-hidden size={16} strokeWidth={1.75} />
      {label}
    </button>
  );
}
