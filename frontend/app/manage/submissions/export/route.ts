import type { NextRequest } from 'next/server';

import { getLecturer, getRound, getRubricForm, getSubmission, listDepartments } from '@/lib/backend/api';
import { BackendError, getCurrentUser } from '@/lib/backend/client';
import { SUBMISSION_STATUS_LABEL } from '@/lib/backend/labels';
import { csvResponse } from '@/lib/csv-response';
import { sheetsCsv, type SheetForCsv } from '@/lib/import-rows';
import type { RubricForm } from '@/types/backend';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SHEETS = 100;

/**
 * GET /manage/submissions/export?sheet=<id>&sheet=<id>…: the chosen sheets in one CSV, a lecturer
 * and the sheet's status on every line (staff export many at once). The backend decides which
 * sheets the caller may read; one it refuses is left out.
 */
export async function GET(request: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return new Response('ยังไม่ได้เข้าสู่ระบบ', { status: 401 });
  const ids = [...new Set(request.nextUrl.searchParams.getAll('sheet'))].filter((id) => UUID.test(id));
  if (ids.length === 0) return new Response('ยังไม่ได้เลือกใบ', { status: 400 });
  if (ids.length > MAX_SHEETS) return new Response(`เลือกได้ไม่เกิน ${MAX_SHEETS} ใบต่อครั้ง`, { status: 400 });

  try {
    const submissions = (await Promise.all(ids.map((id) => getSubmission(id).catch(() => null)))).filter(
      (sheet) => sheet !== null,
    );
    const forms = new Map<number, RubricForm | null>();
    const roundNames = new Map<number, string>();
    for (const roundId of new Set(submissions.map((sheet) => sheet.round_id))) {
      const round = await getRound(roundId);
      roundNames.set(roundId, round?.name_th ?? `รอบ ${roundId}`);
      forms.set(roundId, round ? await getRubricForm(round.rubric_version_id) : null);
    }
    const lecturers = await Promise.all(submissions.map((sheet) => getLecturer(sheet.lecturer_id).catch(() => null)));
    const sheets: SheetForCsv[] = submissions.flatMap((sheet, index) => {
      const form = forms.get(sheet.round_id);
      return form
        ? [
            {
              lecturer: lecturers[index] ?? { name_th: sheet.lecturer_id, email: '' },
              status: SUBMISSION_STATUS_LABEL[sheet.status],
              form,
              entries: sheet.entries,
            },
          ]
        : [];
    });
    sheets.sort((a, b) => a.lecturer.name_th.localeCompare(b.lecturer.name_th, 'th'));

    const departments = await listDepartments();
    const department = departments.items.find((d) => d.id === me.lecturer.department_id);
    const meta = [
      ...(department ? [['#สาขา', department.name_th, department.id]] : []),
      ...[...roundNames].map(([id, name]) => ['#รอบ', name, id]),
    ];
    const year = [...roundNames.values()][0]?.match(/\d{4}/)?.[0] ?? 'sheets';
    return csvResponse(sheetsCsv(sheets, meta), `sheets-${year}-${sheets.length}.csv`);
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
