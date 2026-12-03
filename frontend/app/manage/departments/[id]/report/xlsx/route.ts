import type { NextRequest } from 'next/server';

import { getDepartmentReport } from '@/lib/backend/api';
import { BackendError } from '@/lib/backend/client';
import { fromDepartmentReport, missingByLecturer } from '@/lib/department-totals';
import { totalsWorkbook, xlsxResponse } from '@/lib/department-xlsx';

/**
 * GET /manage/departments/{id}/report/xlsx: the department report as Excel (#413), with the same
 * filters as the page. Who may read it is the backend's call; its 403 comes straight back.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const search = request.nextUrl.searchParams;
  const departmentId = Number(id);
  const from = Number(search.get('academic_year_from'));
  const to = Number(search.get('academic_year_to'));
  if (![departmentId, from, to].every(Number.isInteger)) {
    return new Response('ต้องระบุสาขาและช่วงปีการศึกษา', { status: 400 });
  }
  try {
    const report = await getDepartmentReport(departmentId, {
      academic_year_from: from,
      academic_year_to: to,
      category_code: search.get('category_code') || undefined,
      lecturer_id: search.get('lecturer_id') || undefined,
    });
    const { categories, rows } = fromDepartmentReport(report);
    const body = await totalsWorkbook({
      title: `รายงานสาขา${report.department.name_th} ปีการศึกษา ${from}-${to}`,
      basis: 'เฉพาะใบที่ส่งแล้ว (คะแนนที่บันทึกไว้ตอนส่ง) คะแนนหลังตัดเพดาน',
      categories,
      rows,
      missing: missingByLecturer(report.missing),
      years: Array.from({ length: to - from + 1 }, (_, index) => to - index),
    });
    return xlsxResponse(body, `department-report-${departmentId}-${from}-${to}.xlsx`);
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
