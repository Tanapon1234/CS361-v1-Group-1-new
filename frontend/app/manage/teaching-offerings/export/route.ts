import type { NextRequest } from 'next/server';

import { isLecturerOnly } from '@/lib/auth/permissions';
import { getLecturer, listTeachingOfferings } from '@/lib/backend/api';
import { BackendError, getCurrentUser } from '@/lib/backend/client';
import { toCsv } from '@/lib/csv';
import { csvResponse } from '@/lib/csv-response';
import { OFFERING_COLUMNS, offeringsCsv, ownerRows } from '@/lib/import-rows';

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
