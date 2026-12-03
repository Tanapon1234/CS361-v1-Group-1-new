'use server';

import { backend } from '@/lib/backend/client';
import { attempt, compact, int, num, requiredText, text, type ActionState } from '@/lib/backend/form';
import { thaiOfferingMessage } from '@/lib/backend/offering-messages';
import type { ImportOutcome, OfferingBody, DepartmentOfferingBody } from '@/lib/import-rows';

/** The ScheduleFields rows, sent as one JSON field; the backend validates each slot */
function schedule(form: FormData): unknown[] {
  try {
    const parsed: unknown = JSON.parse(text(form, 'schedule_json') ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function offeringBody(form: FormData) {
  return {
    academic_year: int(form, 'academic_year'),
    term: int(form, 'term'),
    course_code: requiredText(form, 'course_code'),
    section_no: text(form, 'section_no'),
    title: text(form, 'title'),
    student_count: int(form, 'student_count'),
    credits: num(form, 'credits'),
    schedule: schedule(form),
  };
}

export async function createTeachingOffering(lecturerId: string, _: ActionState, form: FormData): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(
      () => backend('POST', `/lecturers/${lecturerId}/teaching-offerings`, { body: offeringBody(form) }),
      'เพิ่มรายวิชาแล้ว',
    ),
  );
}

export async function updateTeachingOffering(offeringId: string, _: ActionState, form: FormData): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(() =>
      // year, term and course code cannot be cleared: leave them out when the form has none
      backend('PATCH', `/teaching-offerings/${offeringId}`, {
        body: compact(
          Object.fromEntries(
            Object.entries(offeringBody(form)).map(([key, value]) => [
              key,
              ['academic_year', 'term', 'course_code'].includes(key) && !value ? undefined : value,
            ]),
          ),
        ),
      }),
    ),
  );
}

export async function deleteTeachingOffering(offeringId: string): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(() => backend('DELETE', `/teaching-offerings/${offeringId}`), 'ลบรายวิชาแล้ว'),
  );
}

/** The owner confirms an offering staff made or changed on their behalf */
export async function confirmTeachingOffering(offeringId: string): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(() => backend('POST', `/teaching-offerings/${offeringId}/confirm`), 'ยืนยันรายวิชาแล้ว'),
  );
}

/**
 * Create the rows the import preview marked ready, one request each, in file order. A rejected row
 * does not stop the rest; each row reports its own result.
 */
export async function importTeachingOfferings(
  lecturerId: string,
  rows: { line: number; body: OfferingBody }[],
): Promise<ImportOutcome[]> {
  const outcomes: ImportOutcome[] = [];
  for (const { line, body } of rows) {
    const state = thaiOfferingMessage(
      await attempt(() => backend('POST', `/lecturers/${lecturerId}/teaching-offerings`, { body }), 'เพิ่มแล้ว'),
    );
    outcomes.push({ line, ok: !!state?.ok, message: state?.message ?? '' });
  }
  return outcomes;
}

/** The department import (staff): like importTeachingOfferings, each row to its own lecturer */
export async function importDepartmentOfferings(
  rows: { line: number; body: DepartmentOfferingBody }[],
): Promise<ImportOutcome[]> {
  const outcomes: ImportOutcome[] = [];
  for (const { line, body } of rows) {
    const { lecturer_id: lecturerId, ...offering } = body;
    const state = thaiOfferingMessage(
      await attempt(() => backend('POST', `/lecturers/${lecturerId}/teaching-offerings`, { body: offering }), 'เพิ่มแล้ว'),
    );
    outcomes.push({ line, ok: !!state?.ok, message: state?.message ?? '' });
  }
  return outcomes;
}
