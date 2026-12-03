import ExcelJS from 'exceljs';

import { SUBMISSION_STATUS_LABEL } from '@/lib/backend/labels';
import { type ScoreRow, type TotalsCategory, yearTotals } from '@/lib/department-totals';

/**
 * A department's totals as an Excel workbook (#413). "รายคน" lists one row per lecturer and year;
 * "สรุปรายปี" adds them up with SUMIF formulas, so whoever checks the totals can see where each
 * number comes from and Excel recalculates it if a row is corrected. Each formula also carries its
 * computed value, so a previewer that does not calculate still shows the right number.
 */

const FONT = { name: 'TH Sarabun New', size: 14 };
const SCORE = '#,##0.00';

export interface TotalsWorkbookInput {
  title: string;
  /** One line under the title saying which sheets the numbers count */
  basis: string;
  categories: TotalsCategory[];
  rows: ScoreRow[];
  /** Lecturers with no data, with the years they miss */
  missing?: { name: string; years: number[] }[];
  /** Years to list in the summary even with no data, so an empty year reads 0 */
  years?: number[];
}

function heading(sheet: ExcelJS.Worksheet, title: string, basis: string) {
  sheet.addRow([title]).font = { ...FONT, bold: true, size: 16 };
  sheet.addRow([basis]).font = { ...FONT, italic: false, color: { argb: 'FF555555' } };
  sheet.addRow([]);
}

function headerRow(sheet: ExcelJS.Worksheet, labels: string[]) {
  const row = sheet.addRow(labels);
  row.font = { ...FONT, bold: true };
  row.eachCell((cell) => {
    cell.border = { bottom: { style: 'thin' } };
  });
  return row;
}

export async function totalsWorkbook({ title, basis, categories, rows, missing = [], years = [] }: TotalsWorkbookInput) {
  const workbook = new ExcelJS.Workbook();
  const summary = workbook.addWorksheet('สรุปรายปี');
  const people = workbook.addWorksheet('รายคน');

  // --- รายคน: the rows every total is made of
  heading(people, title, basis);
  headerRow(people, ['ปีการศึกษา', 'รอบ', 'อาจารย์', 'สถานะ', ...categories.map((c) => `${c.code}. ${c.name}`), 'รวม']);
  const first = people.rowCount + 1;
  for (const row of rows) {
    people.addRow([
      row.year,
      row.round,
      row.name,
      row.status ? SUBMISSION_STATUS_LABEL[row.status] : '',
      ...categories.map((c) => row.scores[c.code] ?? 0),
      row.total,
    ]);
  }
  const last = Math.max(first, people.rowCount);
  const scoreColumn = (index: number) => people.getColumn(5 + index).letter; // categories start at E
  const totalColumn = people.getColumn(5 + categories.length).letter;

  // --- สรุปรายปี: SUMIF over รายคน, one row per year
  heading(summary, title, basis);
  headerRow(summary, ['ปีการศึกษา', 'จำนวนอาจารย์ที่มีข้อมูล', ...categories.map((c) => `${c.code}. ${c.name}`), 'รวม']);
  const range = (column: string) => `'รายคน'!$${column}$${first}:$${column}$${last}`;
  const yearRange = `'รายคน'!$A$${first}:$A$${last}`;
  for (const year of yearTotals(rows, categories, years)) {
    const at = summary.rowCount + 1;
    summary.addRow([
      year.year,
      { formula: `COUNTIF(${yearRange},A${at})`, result: year.people },
      ...categories.map((c, index) => ({
        formula: `SUMIF(${yearRange},A${at},${range(scoreColumn(index))})`,
        result: year.scores[c.code],
      })),
      { formula: `SUMIF(${yearRange},A${at},${range(totalColumn)})`, result: year.total },
    ]);
  }

  if (missing.length) {
    const sheet = workbook.addWorksheet('ยังไม่มีข้อมูล');
    heading(sheet, title, 'อาจารย์ที่ยังไม่มีใบในปีนั้น');
    headerRow(sheet, ['อาจารย์', 'ปีที่ยังไม่มีข้อมูล']);
    for (const person of missing) sheet.addRow([person.name, person.years.join(', ')]);
    sheet.getColumn(1).width = 34;
    sheet.getColumn(2).width = 48;
  }

  for (const sheet of [summary, people]) {
    sheet.eachRow((row, number) => {
      if (number > 3) row.font = { ...FONT, bold: row.font?.bold ?? false };
    });
  }
  for (let column = 5; column <= 5 + categories.length; column += 1) people.getColumn(column).numFmt = SCORE;
  for (let column = 3; column <= 3 + categories.length; column += 1) summary.getColumn(column).numFmt = SCORE;
  people.getColumn(2).width = 28;
  people.getColumn(3).width = 34;
  people.getColumn(4).width = 18;
  summary.getColumn(2).width = 22;
  for (const sheet of [summary, people]) {
    sheet.getColumn(1).width = 12;
    sheet.views = [{ state: 'frozen', ySplit: 4 }];
  }
  for (let index = 0; index <= categories.length; index += 1) {
    people.getColumn(5 + index).width = 16;
    summary.getColumn(3 + index).width = 16;
  }

  return workbook.xlsx.writeBuffer();
}

export function xlsxResponse(body: ExcelJS.Buffer, filename: string): Response {
  return new Response(body as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
