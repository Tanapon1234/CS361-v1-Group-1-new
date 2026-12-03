import ExcelJS from 'exceljs';

import type { Entry, RubricForm, RubricFormSection, RubricItem } from '@/types/backend';

/**
 * Fills the faculty's workload workbook (lib/templates/workload-form.xlsx, the
 * "แบบฟอร์มกรอกภาระงาน" Excel file) with a sheet's lines (#404). Only the cells a lecturer types
 * into are written: course or title, quantity, participation, the type number (งาน*, ชนิดงาน*...)
 * and the reference. The template's own formulas compute weights, scores, caps and the summary when
 * Excel opens the file, exactly as when a lecturer fills it in by hand.
 *
 * Each section code maps to its block of input rows in the template. A line whose section has no
 * block, or that does not fit in its block's rows, is listed on a notes sheet instead.
 */

type Column = string;

interface RowBlock {
  kind: 'rows';
  code: string;
  sheet: string;
  /** First and last input row, inclusive */
  rows: [number, number];
  label?: Column;
  /** Quantity column; without one, a line of quantity n takes n rows (one per order, topic ...) */
  quantity?: Column;
  /** The quantity column counts hours: a line counted in credits is converted at this rate */
  hoursPerCredit?: number;
  participation?: Column;
  type?: Column;
  /** Weight typed in by hand (no formula in the template) */
  weight?: Column;
  reference?: Column;
}

/** Positions scored by an assessor (3.1, 3.2): one fixed row per type, the score typed in */
interface TypeRowBlock {
  kind: 'type-rows';
  code: string;
  sheet: string;
  rows: [number, number];
  type: Column;
  weight: Column;
  score: Column;
}

/** Category 5: one score cell per section */
interface ScoreCell {
  kind: 'score';
  code: string;
  sheet: string;
  cell: string;
}

type Block = RowBlock | TypeRowBlock | ScoreCell;

const TEACHING = 'งานสอน';
const ACADEMIC = 'งานวิชาการ';
const ADMIN = 'งานบริหาร';
const SERVICE = 'งานบริการ';
const SPECIAL = 'คะแนนพิเศษ';
const SUMMARY = 'สรุปคะแนนคณาจารย์ทั่วไป';

const teaching = (code: string, rows: [number, number], extra: Partial<RowBlock> = {}): RowBlock => ({
  kind: 'rows',
  code,
  sheet: TEACHING,
  rows,
  label: 'D',
  quantity: 'E',
  type: 'F',
  reference: 'I',
  ...extra,
});

const academic = (code: string, rows: [number, number], extra: Partial<RowBlock> = {}): RowBlock => ({
  kind: 'rows',
  code,
  sheet: ACADEMIC,
  rows,
  label: 'C',
  participation: 'D',
  type: 'E',
  reference: 'H',
  ...extra,
});

const service = (code: string, rows: [number, number]): RowBlock => ({
  kind: 'rows',
  code,
  sheet: SERVICE,
  rows,
  type: 'E',
  reference: 'H',
});

/** Read from the template (รอบ 2-2568): the rows between each block's header and its total */
export const BLOCKS: Block[] = [
  teaching('1.1', [8, 16], { hoursPerCredit: 15, reference: 'J' }),
  teaching('1.2', [22, 31], { hoursPerCredit: 45, reference: 'J' }),
  teaching('1.3', [37, 41]),
  teaching('1.4', [47, 52]),
  teaching('1.5', [58, 62]),
  teaching('1.6', [70, 76], { hoursPerCredit: 15, reference: 'J' }),
  teaching('1.7', [82, 86], { hoursPerCredit: 45, reference: 'J' }),
  teaching('1.8', [92, 95]),
  teaching('1.9', [101, 102], { label: 'C' }),
  teaching('1.10', [107, 108]),
  teaching('1.11', [113, 114]),

  academic('2.1', [9, 14]),
  academic('2.2', [20, 23], { weight: 'F' }),
  academic('2.3.1', [30, 37]),
  academic('2.3.2', [43, 49]),
  academic('2.3.3', [54, 61]),
  academic('2.3.4', [66, 72]),
  academic('2.3.5', [77, 83]),
  academic('2.4.1', [90, 96]),
  academic('2.4.2', [101, 108]),
  academic('2.5', [114, 122]),
  academic('2.6.1', [128, 133]),
  // Book chapters: the number of chapters goes where the other blocks have the type
  academic('2.6.2', [138, 142], { type: undefined, quantity: 'E' }),
  academic('2.7', [149, 164]),
  academic('2.8.1', [170, 182]),
  academic('2.8.2', [187, 194]),
  academic('2.9', [200, 207]),
  academic('2.10', [213, 219]),

  { kind: 'type-rows', code: '3.1', sheet: ADMIN, rows: [4, 8], type: 'F', weight: 'G', score: 'I' },
  { kind: 'type-rows', code: '3.2', sheet: ADMIN, rows: [16, 17], type: 'F', weight: 'G', score: 'I' },
  { kind: 'rows', code: '3.3', sheet: ADMIN, rows: [24, 33], label: 'F', type: 'G' },
  { kind: 'rows', code: '3.4', sheet: ADMIN, rows: [39, 41], label: 'F', type: 'G' },
  { kind: 'rows', code: '3.5', sheet: ADMIN, rows: [46, 52], type: 'G' },
  {
    kind: 'rows',
    code: '3.6',
    sheet: ADMIN,
    rows: [56, 63],
    label: 'E',
    participation: 'F',
    type: 'G',
    reference: 'J',
  },

  service('4.1.1', [6, 25]),
  service('4.2.1', [34, 43]),
  service('4.2.2', [48, 50]),
  service('4.3', [61, 74]),
  service('4.4', [79, 89]),
  service('4.5', [94, 98]),
  service('4.6', [103, 107]),

  { kind: 'score', code: '5.1', sheet: SPECIAL, cell: 'H5' },
  { kind: 'score', code: '5.2', sheet: SPECIAL, cell: 'H6' },
  { kind: 'score', code: '5.3', sheet: SPECIAL, cell: 'H7' },
  { kind: 'score', code: '5.4', sheet: SPECIAL, cell: 'H8' },
];

export interface WorkbookSheetInfo {
  lecturerName: string;
  rankLabel: string;
  departmentName: string;
  /** e.g. "1 มกราคม 2569 - 30 มิถุนายน 2569" */
  periodText: string;
  salaryEffectiveOn: string | null;
  academicYear: number | null;
  semester: number | null;
}

export interface FillResult {
  /** Lines that could not be placed, one sentence each, also written to the notes sheet */
  notes: string[];
}

const NOTES_SHEET = 'หมายเหตุจากระบบ';

function allSections(sections: RubricFormSection[]): RubricFormSection[] {
  return sections.flatMap((section) => [section, ...allSections(section.children)]);
}

/** The item's number on the form: "1 นักศึกษา < 100 คน" is type 1; else its place in the section */
export function typeNumber(item: RubricItem, section: RubricFormSection): number {
  const match = item.label_th.trim().match(/^(\d+)[\s.)]/);
  if (match) return Number(match[1]);
  return section.items.findIndex((candidate) => candidate.id === item.id) + 1;
}

/**
 * The template's weight for each type number of a block, read from its weight formula, e.g.
 * `=IF(E30=1,2.5,IF(E30=2,2.25,...))` gives 1 -> 2.5, 2 -> 2.25. Empty when the block has none.
 */
function templateWeights(sheet: ExcelJS.Worksheet, typeColumn: Column, row: number): Map<number, number> {
  const weights = new Map<number, number>();
  const ref = `${typeColumn}${row}`;
  sheet.getRow(row).eachCell((cell) => {
    const formula = cell.type === ExcelJS.ValueType.Formula ? cell.formula : undefined;
    if (!formula || !formula.includes(ref)) return;
    for (const match of formula.matchAll(new RegExp(`${ref}\\s*=\\s*(\\d+)\\s*,\\s*"?([\\d.]+)"?`, 'g'))) {
      const type = Number(match[1]);
      if (!weights.has(type)) weights.set(type, Number(match[2]));
    }
  });
  return weights;
}

/**
 * The template's type number for a line. The rubric's item order need not follow the form's
 * numbering, so the weight decides when exactly one type carries the line's weight; otherwise the
 * item's own number ("1 ...") or its place in its section.
 */
function templateType(weights: Map<number, number>, entry: Entry, item: RubricItem, section: RubricFormSection) {
  if (entry.weight_applied != null) {
    const matching = [...weights].filter(([, weight]) => Math.abs(weight - Number(entry.weight_applied)) < 1e-9);
    if (matching.length === 1) return matching[0][0];
  }
  return typeNumber(item, section);
}

function lineLabel(entry: Entry): string | null {
  const course = [entry.course_code, entry.section_no ? `ตอน ${entry.section_no}` : null].filter(Boolean).join(' ');
  return [course, entry.title].filter(Boolean).join(' ') || null;
}

function reference(entry: Entry, label: string | null, labelHasColumn: boolean): string | null {
  const parts = [labelHasColumn ? null : label, entry.note, entry.confirmed_by_owner ? null : '(รออาจารย์ยืนยัน)'];
  return parts.filter(Boolean).join(' ') || null;
}

/** Write a value only into an input cell; a formula cell is the template's and is never touched */
function put(sheet: ExcelJS.Worksheet, address: string, value: ExcelJS.CellValue): boolean {
  const cell = sheet.getCell(address);
  if (cell.type === ExcelJS.ValueType.Formula) return false;
  cell.value = value;
  return true;
}

export function fillWorkbook(
  workbook: ExcelJS.Workbook,
  form: RubricForm,
  entries: Entry[],
  info: WorkbookSheetInfo
): FillResult {
  const notes: string[] = [];
  const sheet = (name: string) => {
    const found = workbook.getWorksheet(name);
    if (!found) throw new Error(`The template has no sheet "${name}"`);
    return found;
  };

  // --- header ---------------------------------------------------------------------------
  const summary = sheet(SUMMARY);
  if (info.salaryEffectiveOn) put(summary, 'B5', new Date(info.salaryEffectiveOn));
  put(summary, 'D5', info.periodText);
  put(summary, 'B6', info.lecturerName);
  put(summary, 'E6', info.rankLabel);
  put(summary, 'B7', info.departmentName);
  if (info.semester && info.academicYear) {
    put(
      sheet(TEACHING),
      'B2',
      `งานสอนเฉลี่ย 6 ชม.บรรยาย/สัปดาห์/ภาคการศึกษาที่ ${info.semester} ปีการศึกษา ${info.academicYear}`
    );
  }

  // --- lines ----------------------------------------------------------------------------
  const blockOf = new Map(BLOCKS.map((block) => [block.code, block]));
  const place = new Map<number, { item: RubricItem; section: RubricFormSection }>();
  for (const category of form.categories) {
    for (const section of allSections(category.sections)) {
      for (const item of section.items) place.set(item.id, { item, section });
    }
  }
  const nextRow = new Map<string, number>();
  const specialScores = new Map<string, number>();

  for (const entry of entries.toSorted((a, b) => a.sort_order - b.sort_order)) {
    const found = place.get(entry.item_id);
    const label = lineLabel(entry);
    const name = label ?? found?.item.label_th ?? `รายการ ${entry.id.slice(0, 8)}`;
    if (!found) {
      notes.push(`${name}: ไม่พบข้อนี้ในเกณฑ์ของรอบ`);
      continue;
    }
    const { item, section } = found;
    const block = blockOf.get(section.code);
    if (!block) {
      notes.push(`${section.code} ${name}: แบบฟอร์มไม่มีหัวข้อ ${section.code} คะแนน ${entry.score}`);
      continue;
    }
    if (block.kind === 'score') {
      specialScores.set(block.cell, (specialScores.get(block.cell) ?? 0) + entry.score);
      continue;
    }

    const target = sheet(block.sheet);
    const type = typeNumber(item, section);
    if (block.kind === 'type-rows') {
      const row = block.rows[0] + type - 1;
      if (row > block.rows[1]) {
        notes.push(`${section.code} ${name}: ชนิด ${type} ไม่มีแถวในแบบฟอร์ม คะแนน ${entry.score}`);
        continue;
      }
      put(target, `${block.type}${row}`, type);
      put(target, `${block.weight}${row}`, entry.weight_applied);
      put(target, `${block.score}${row}`, entry.score);
      continue;
    }

    // Without a quantity column each row is one unit (an order, a paper): repeat the line
    const quantity = Number(entry.quantity);
    const copies = block.quantity ? 1 : Number.isInteger(quantity) && quantity > 1 ? quantity : 1;
    const first = nextRow.get(block.code) ?? block.rows[0];
    const free = block.rows[1] - first + 1;
    if (copies > free) {
      notes.push(
        `${section.code} ${name}: แถวในแบบฟอร์มไม่พอ (เหลือ ${Math.max(free, 0)} แถว ต้องใช้ ${copies}) คะแนน ${entry.score}`
      );
      continue;
    }
    const lineType = block.type
      ? templateType(templateWeights(target, block.type, first), entry, item, section)
      : type;
    for (let row = first; row < first + copies; row += 1) {
      if (block.label && label) put(target, `${block.label}${row}`, label);
      if (block.quantity) {
        const value = block.hoursPerCredit && item.unit === 'credit' ? quantity * block.hoursPerCredit : quantity;
        put(target, `${block.quantity}${row}`, value);
      }
      if (block.participation) put(target, `${block.participation}${row}`, Number(entry.participation_pct));
      if (block.type) put(target, `${block.type}${row}`, lineType);
      if (block.weight) put(target, `${block.weight}${row}`, entry.weight_applied);
      const note = reference(entry, label, !!block.label);
      if (block.reference && note) put(target, `${block.reference}${row}`, note);
    }
    nextRow.set(block.code, first + copies);
  }

  for (const [cell, score] of specialScores) put(sheet(SPECIAL), cell, score);

  if (notes.length > 0) {
    const sheetOfNotes = workbook.addWorksheet(NOTES_SHEET);
    sheetOfNotes.getColumn(1).width = 110;
    sheetOfNotes.addRow(['รายการในใบภาระงานที่ระบบใส่ลงแบบฟอร์มไม่ได้ ต้องกรอกเองหรือตรวจสอบ']).font = { bold: true };
    for (const note of notes) sheetOfNotes.addRow([note]);
  }
  // The formulas were saved without results: Excel computes them all when the file opens
  workbook.calcProperties.fullCalcOnLoad = true;
  return { notes };
}
