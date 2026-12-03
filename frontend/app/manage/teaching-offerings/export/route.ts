import type { NextRequest } from 'next/server';

import type { Me } from '@/types/backend';

import { isLecturerOnly } from '@/lib/auth/permissions';
import { MAX_PAGE, getLecturer, listDepartments, listLecturers, listTeachingOfferings } from '@/lib/backend/api';
import { BackendError, getCurrentUser } from '@/lib/backend/client';
import { toCsv } from '@/lib/csv';
import { csvResponse } from '@/lib/csv-response';
import {
  DEPARTMENT_OFFERING_COLUMNS,
  OFFERING_COLUMNS,
  departmentOfferingsCsv,
  offeringsCsv,
  ownerRows,
} from '@/lib/import-rows';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /manage/teaching-offerings/export?lecturer=<id>: a lecturer's offerings as CSV, in the import's
 * columns, under a metadata row naming the lecturer. `template=1` gives that row and the header alone.
 * The backend decides who may read whose.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const me = await getCurrentUser();
  if (!me) return new Response('ยังไม่ได้เข้าสู่ระบบ', { status: 401 });
  if (params.get('department') === '1') return departmentExport(me, params.get('template') === '1');
  const picked = params.get('lecturer');
  const lecturerId = !isLecturerOnly(me) && picked && UUID.test(picked) ? picked : me.lecturer.lecturer_id;
  try {
    const lecturer = lecturerId === me.lecturer.lecturer_id ? me.lecturer : await getLecturer(lecturerId);
    if (!lecturer) return new Response('ไม่พบอาจารย์', { status: 404 });
    const owner = { id: lecturer.lecturer_id, name: lecturer.name_th };
    if (params.get('template') === '1') {
      return csvResponse(
        toCsv([...ownerRows(owner), OFFERING_COLUMNS.map((c) => c.label)]),
        'teaching-offerings-template.csv',
      );
    }
    const offerings = await listTeachingOfferings(lecturerId);
    return csvResponse(offeringsCsv(offerings.items, owner), 'teaching-offerings.csv');
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}

/**
 * `?department=1`: every lecturer of the caller's department in one file, a lecturer per row (staff
 * enter many at once). The backend still decides whose courses the caller may read.
 */
async function departmentExport(me: Me, template: boolean): Promise<Response> {
  const departmentId = me.lecturer.department_id;
  if (departmentId === null) return new Response('ยังไม่มีสาขา', { status: 400 });
  try {
    const [departments, lecturers] = await Promise.all([
      listDepartments(),
      listLecturers({ department_id: departmentId, is_active: true, limit: MAX_PAGE }),
    ]);
    const department = {
      id: String(departmentId),
      name: departments.items.find((d) => d.id === departmentId)?.name_th ?? `สาขา ${departmentId}`,
      kind: 'department' as const,
    };
    const people = lecturers.items.filter((l) => l.lecturer_id !== me.lecturer.lecturer_id);
    if (template) {
      return csvResponse(
        toCsv([...ownerRows(department), DEPARTMENT_OFFERING_COLUMNS.map((c) => c.label)]),
        'department-teaching-offerings-template.csv',
      );
    }
    const offerings = (
      await Promise.all(people.map((l) => listTeachingOfferings(l.lecturer_id).catch(() => null)))
    ).flatMap((page) => page?.items ?? []);
    return csvResponse(departmentOfferingsCsv(people, offerings, department), 'department-teaching-offerings.csv');
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
