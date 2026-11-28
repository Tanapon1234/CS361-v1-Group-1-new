'use server';

import { backend } from '@/lib/backend/client';
import { attempt, compact, int, num, requiredText, text, type ActionState } from '@/lib/backend/form';
import { thaiOfferingMessage } from '@/lib/backend/offering-messages';

function offeringBody(form: FormData) {
  return {
    academic_year: int(form, 'academic_year'),
    term: int(form, 'term'),
    course_code: requiredText(form, 'course_code'),
    section_no: text(form, 'section_no'),
    title: text(form, 'title'),
    student_count: int(form, 'student_count'),
    credits: num(form, 'credits'),
  };
}

export async function createTeachingOffering(
  lecturerId: string,
  _: ActionState,
  form: FormData
): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(
      () => backend('POST', `/lecturers/${lecturerId}/teaching-offerings`, { body: offeringBody(form) }),
      'เพิ่มการเปิดสอนแล้ว'
    )
  );
}

export async function updateTeachingOffering(
  offeringId: string,
  _: ActionState,
  form: FormData
): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(() =>
      // year, term and course code cannot be cleared: leave them out when the form has none
      backend('PATCH', `/teaching-offerings/${offeringId}`, {
        body: compact(
          Object.fromEntries(
            Object.entries(offeringBody(form)).map(([key, value]) => [
              key,
              ['academic_year', 'term', 'course_code'].includes(key) && !value ? undefined : value,
            ])
          )
        ),
      })
    )
  );
}

export async function deleteTeachingOffering(offeringId: string): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(() => backend('DELETE', `/teaching-offerings/${offeringId}`), 'ลบการเปิดสอนแล้ว')
  );
}

/** The owner confirms an offering staff made or changed on their behalf */
export async function confirmTeachingOffering(offeringId: string): Promise<ActionState> {
  return thaiOfferingMessage(
    await attempt(() => backend('POST', `/teaching-offerings/${offeringId}/confirm`), 'ยืนยันการเปิดสอนแล้ว')
  );
}
