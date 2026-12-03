import type { NextRequest } from 'next/server';

import { getRoundReport, listDepartments, listRounds } from '@/lib/backend/api';
import { BackendError } from '@/lib/backend/client';
import { fromRoundReports } from '@/lib/department-totals';
import { totalsWorkbook, xlsxResponse } from '@/lib/department-xlsx';

/**
 * GET /manage/department-overview/export?department_id=: the overview's totals for every round as
 * Excel (#413). The backend decides who may read each round's report, so a lecturer without the
 * right gets its 403 here, not an empty workbook.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('department_id');
  const departmentId = raw ? Number(raw) : undefined;
  if (departmentId !== undefined && !Number.isInteger(departmentId)) {
    return new Response('department_id ไม่ถูกต้อง', { status: 400 });
  }
  try {
    const [rounds, departments] = await Promise.all([listRounds(), listDepartments()]);
    const reports = await Promise.all(rounds.items.map((round) => getRoundReport(round.id, departmentId)));
    const { categories, rows } = fromRoundReports(reports);
    const department = departments.items.find((d) => d.id === departmentId);
    const body = await totalsWorkbook({
      title: `ภาพรวมสาขา${department ? department.name_th : ''}`,
      basis: 'นับทุกใบในแต่ละรอบ รวมใบร่างที่ยังเปลี่ยนได้ คะแนนหลังตัดเพดาน',
      categories,
      rows,
      years: rounds.items.map((round) => round.academic_year),
    });
    return xlsxResponse(body, `department-overview-${departmentId ?? 'all'}.xlsx`);
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 502;
    return new Response(error instanceof BackendError ? error.message : 'export ไม่สำเร็จ', { status });
  }
}
