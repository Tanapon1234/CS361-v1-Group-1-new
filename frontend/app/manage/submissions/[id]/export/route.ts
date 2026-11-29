import type { NextRequest } from 'next/server';

import { getRound, getRubricForm, getSubmission } from '@/lib/backend/api';
import { BackendError } from '@/lib/backend/client';
import { csvResponse } from '@/lib/csv-response';
import { entriesCsv, entriesTemplateCsv } from '@/lib/import-rows';

/**
 * GET /manage/submissions/{id}/export: the sheet's lines as CSV, in the import's columns.
 * `template=1` gives every item of the sheet's rubric with the quantity blank, to fill in and import.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const submission = await getSubmission(id);
    if (!submission) return new Response('ไม่พบใบภาระงาน', { status: 404 });
    const round = await getRound(submission.round_id);
    const form = round ? await getRubricForm(round.rubric_version_id) : null;
    if (!form) return new Response('ไม่พบเกณฑ์ของใบนี้', { status: 404 });
    return request.nextUrl.searchParams.get('template') === '1'
      ? csvResponse(entriesTemplateCsv(form), `sheet-template-${form.code}.csv`)
      : csvResponse(entriesCsv(form, submission.entries), `sheet-${id.slice(0, 8)}.csv`);
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
