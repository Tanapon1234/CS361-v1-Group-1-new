import { readFile } from 'node:fs/promises';
import path from 'node:path';

import ExcelJS from 'exceljs';
import type { NextRequest } from 'next/server';

import { getLecturer, getRound, getRubricForm, getSubmission, listDepartments } from '@/lib/backend/api';
import { BackendError } from '@/lib/backend/client';
import { RANK_LABEL } from '@/lib/backend/labels';
import { csvResponse } from '@/lib/csv-response';
import { entriesCsv, entriesTemplateCsv } from '@/lib/import-rows';
import { fillWorkbook } from '@/lib/workload-xlsx';
import type { EvaluationRound, Lecturer, RubricForm, SubmissionDetail } from '@/types/backend';

/** The faculty's workload workbook (รอบ 2-2568); traced into the build by next.config.ts */
const TEMPLATE = path.join(process.cwd(), 'lib/templates/workload-form.xlsx');

function thaiDate(value: string): string {
  return new Date(value).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** The sheet written into the faculty's workbook: the lecturer's lines in its input cells */
async function workbookResponse(
  submission: SubmissionDetail,
  round: EvaluationRound | null,
  form: RubricForm,
  lecturer: Lecturer | null
): Promise<Response> {
  const workbook = new ExcelJS.Workbook();
  // exceljs types an older Node Buffer
  await workbook.xlsx.load((await readFile(TEMPLATE)) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const departments = await listDepartments();
  fillWorkbook(workbook, form, submission.entries, {
    lecturerName: lecturer?.name_th ?? '',
    rankLabel: RANK_LABEL[submission.rank_snapshot],
    departmentName: departments.items.find((d) => d.id === submission.department_snapshot)?.name_th ?? '',
    periodText: round ? `${thaiDate(round.period_start)} - ${thaiDate(round.period_end)}` : '',
    salaryEffectiveOn: round?.salary_effective_on ?? null,
    academicYear: round?.academic_year ?? null,
    semester: round?.semester ?? null,
  });
  const body = await workbook.xlsx.writeBuffer();
  return new Response(body as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="workload-${submission.id.slice(0, 8)}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * GET /manage/submissions/{id}/export: the sheet's lines as CSV, in the import's columns, under
 * metadata rows naming the lecturer and the sheet.
 * `template=1` gives every item of the sheet's rubric with the quantity blank, to fill in and import.
 * `format=xlsx` gives the faculty's workload workbook with the sheet's lines filled in (#404).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const submission = await getSubmission(id);
    if (!submission) return new Response('ไม่พบใบภาระงาน', { status: 404 });
    const round = await getRound(submission.round_id);
    const form = round ? await getRubricForm(round.rubric_version_id) : null;
    if (!form) return new Response('ไม่พบเกณฑ์ของใบนี้', { status: 404 });
    const lecturer = await getLecturer(submission.lecturer_id);
    const owner = { id: submission.lecturer_id, name: lecturer?.name_th ?? submission.lecturer_id };
    const sheet = { id, round: round?.name_th ?? '' };
    if (request.nextUrl.searchParams.get('format') === 'xlsx') {
      return await workbookResponse(submission, round, form, lecturer);
    }
    return request.nextUrl.searchParams.get('template') === '1'
      ? csvResponse(entriesTemplateCsv(form, owner, sheet), `sheet-template-${form.code}.csv`)
      : csvResponse(entriesCsv(form, submission.entries, owner, sheet), `sheet-${id.slice(0, 8)}.csv`);
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
