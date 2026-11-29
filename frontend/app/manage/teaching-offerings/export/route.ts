import type { NextRequest } from 'next/server';

import { isLecturerOnly } from '@/lib/auth/permissions';
import { listTeachingOfferings } from '@/lib/backend/api';
import { BackendError, getCurrentUser } from '@/lib/backend/client';
import { csvResponse } from '@/lib/csv-response';
import { OFFERING_COLUMNS, offeringsCsv } from '@/lib/import-rows';
import { toCsv } from '@/lib/csv';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /manage/teaching-offerings/export?lecturer=<id>: a lecturer's offerings as CSV, in the import's
 * columns. `template=1` gives the header row alone. The backend decides who may read whose.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get('template') === '1') {
    return csvResponse(toCsv([OFFERING_COLUMNS.map((c) => c.label)]), 'teaching-offerings-template.csv');
  }
  const me = await getCurrentUser();
  if (!me) return new Response('ยังไม่ได้เข้าสู่ระบบ', { status: 401 });
  const picked = params.get('lecturer');
  const lecturerId = !isLecturerOnly(me) && picked && UUID.test(picked) ? picked : me.lecturer.lecturer_id;
  try {
    const offerings = await listTeachingOfferings(lecturerId);
    return csvResponse(offeringsCsv(offerings.items), 'teaching-offerings.csv');
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
