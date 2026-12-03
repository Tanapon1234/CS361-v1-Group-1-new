'use server';

import { redirect } from 'next/navigation';

import { backend } from '@/lib/backend/client';
import { attempt, bool, int, requiredText, text, type ActionState } from '@/lib/backend/form';
import { DEPARTMENT_POSITIONS } from '@/lib/backend/labels';
import { chairsByDepartment } from '@/lib/dept-chairs';
import type { Department, Lecturer } from '@/types/backend';

// --- lecturers ---------------------------------------------------------------------

function lecturerBody(form: FormData) {
  return {
    name_th: requiredText(form, 'name_th'),
    name_en: text(form, 'name_en'),
    rank: text(form, 'rank'),
    department_id: int(form, 'department_id'),
    office: text(form, 'office'),
    phone: text(form, 'phone'),
    phone_extension: text(form, 'phone_extension'),
    email: requiredText(form, 'email'),
    cognito_sub: text(form, 'cognito_sub'),
  };
}

export async function createLecturer(_: ActionState, form: FormData): Promise<ActionState> {
  let created: Lecturer | null = null;
  const state = await attempt(async () => {
    created = await backend<Lecturer>('POST', '/lecturers', { body: lecturerBody(form) });
  });
  if (created) redirect(`/manage/lecturers/${(created as Lecturer).lecturer_id}`);
  return state;
}

/** A department staff account (เจ้าหน้าที่, #399): admin only, always tied to one department */
export async function createStaffAccount(_: ActionState, form: FormData): Promise<ActionState> {
  return attempt(
    () =>
      backend<Lecturer>('POST', '/lecturers', {
        body: {
          kind: 'staff',
          name_th: requiredText(form, 'name_th'),
          email: requiredText(form, 'email'),
          department_id: int(form, 'department_id'),
          phone: text(form, 'phone'),
        },
      }),
    'สร้างบัญชีเจ้าหน้าที่แล้ว'
  );
}

export async function updateLecturer(
  lecturerId: string,
  _: ActionState,
  form: FormData
): Promise<ActionState> {
  const body: Record<string, unknown> = lecturerBody(form);
  // An empty box keeps the current Cognito link; it is write-only so we cannot show it
  if (body.cognito_sub === null) delete body.cognito_sub;
  // Disabled (staff-only) inputs are not sent: leave those fields as they are
  for (const field of ['rank', 'department_id', 'email', 'cognito_sub']) {
    if (!form.has(field)) delete body[field];
  }
  return attempt(() => backend('PATCH', `/lecturers/${lecturerId}`, { body }));
}

export async function setLecturerActive(
  lecturerId: string,
  active: boolean): Promise<ActionState> {
  return attempt(
    () => backend('POST', `/lecturers/${lecturerId}/${active ? 'activate' : 'deactivate'}`),
    active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว'
  );
}

// --- departments --------------------------------------------------------------------

export async function createDepartment(_: ActionState, form: FormData): Promise<ActionState> {
  return attempt(
    () =>
      backend<Department>('POST', '/departments', {
        body: { code: requiredText(form, 'code'), name_th: requiredText(form, 'name_th') },
      }),
    'เพิ่มสาขาแล้ว'
  );
}

export async function updateDepartment(
  departmentId: number,
  _: ActionState,
  form: FormData
): Promise<ActionState> {
  return attempt(() =>
    backend('PATCH', `/departments/${departmentId}`, {
      body: {
        code: requiredText(form, 'code'),
        name_th: requiredText(form, 'name_th'),
        is_active: bool(form, 'is_active'),
      },
    })
  );
}

// --- positions ----------------------------------------------------------------------

export async function createPosition(
  lecturerId: string,
  _: ActionState,
  form: FormData
): Promise<ActionState> {
  const position = requiredText(form, 'position');
  // Faculty-level positions never belong to a department
  const isDepartmentLevel = (DEPARTMENT_POSITIONS as readonly string[]).includes(position);
  return attempt(
    () =>
      backend('POST', `/lecturers/${lecturerId}/positions`, {
        body: {
          position,
          department_id: isDepartmentLevel ? int(form, 'department_id') : null,
          start_date: requiredText(form, 'start_date'),
          end_date: text(form, 'end_date'),
        },
      }),
    'แต่งตั้งแล้ว'
  );
}

export async function endPosition(
  lecturerId: string,
  positionId: string,
  _: ActionState,
  form: FormData
): Promise<ActionState> {
  return attempt(
    () =>
      backend('PATCH', `/lecturers/${lecturerId}/positions/${positionId}`, {
        body: { end_date: text(form, 'end_date') },
      }),
    'บันทึกวันสิ้นสุดวาระแล้ว'
  );
}

export async function deletePosition(
  lecturerId: string,
  positionId: string): Promise<ActionState> {
  return attempt(
    () => backend('DELETE', `/lecturers/${lecturerId}/positions/${positionId}`),
    'ลบแล้ว'
  );
}

/** The day before a YYYY-MM-DD date */
function dayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Appoint the department head (admin): the new chair starts on the chosen day and whoever holds
 * the position in that department ends the day before, so a department has one head at a time.
 */
export async function appointDeptChair(_: ActionState, form: FormData): Promise<ActionState> {
  const departmentId = int(form, 'department_id');
  const lecturerId = requiredText(form, 'lecturer_id');
  const start = requiredText(form, 'start_date');
  if (departmentId === null || !lecturerId || !start) {
    return { ok: false, message: 'เลือกสาขา อาจารย์ และวันเริ่มวาระ' };
  }
  const current = (await chairsByDepartment(start)).get(departmentId) ?? [];
  if (current.some((chair) => chair.lecturer.lecturer_id === lecturerId)) {
    return { ok: false, message: 'อาจารย์ท่านนี้เป็นหัวหน้าสาขานี้อยู่แล้วในวันนั้น' };
  }
  const later = current.find((chair) => chair.position.start_date >= start);
  if (later) {
    return {
      ok: false,
      message: `${later.lecturer.name_th} เริ่มวาระตั้งแต่ ${later.position.start_date} วันเริ่มของคนใหม่ต้องหลังจากนั้น`,
    };
  }
  return attempt(async () => {
    for (const chair of current) {
      await backend('PATCH', `/lecturers/${chair.lecturer.lecturer_id}/positions/${chair.position.id}`, {
        body: { end_date: dayBefore(start) },
      });
    }
    await backend('POST', `/lecturers/${lecturerId}/positions`, {
      body: { position: 'dept_chair', department_id: departmentId, start_date: start, end_date: null },
    });
  }, 'แต่งตั้งหัวหน้าสาขาแล้ว');
}
