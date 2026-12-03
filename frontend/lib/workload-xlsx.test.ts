// Run: node --test lib/workload-xlsx.test.ts (Node strips the types)
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import ExcelJS from 'exceljs';

import type { Entry, RubricForm, RubricItem } from '../types/backend';
import { BLOCKS, fillWorkbook } from './workload-xlsx.ts';

const TEMPLATE = new URL('./templates/workload-form.xlsx', import.meta.url);

async function template(): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await readFile(TEMPLATE)) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  return workbook;
}

function item(id: number, label: string, extra: Partial<RubricItem> = {}): RubricItem {
  return {
    id,
    section_id: 0,
    label_th: label,
    weight_mode: 'fixed',
    weight: 1,
    weight_min: null,
    weight_max: null,
    range_basis: null,
    assessor_position: null,
    assessment_agg: 'none',
    unit: 'topic',
    unit_divisor: 1,
    uses_participation: false,
    counts_teaching_credit: false,
    once_per_round: false,
    tier_min: null,
    tier_max: null,
    field_schema: null,
    is_active: true,
    ...extra,
  };
}

function section(id: number, code: string, items: RubricItem[]) {
  return { id, category_id: 1, parent_id: null, code, name_th: code, cap: null, max_entries: null, sort_order: id, items, children: [] };
}

const FORM = {
  id: 1,
  code: 'test',
  approved_meeting: null,
  approved_on: null,
  base_points: 200,
  overall_cap: 2000,
  min_required: 650,
  min_teaching_credits: 6,
  is_active: true,
  categories: [
    {
      id: 1,
      version_id: 1,
      code: '1',
      name_th: 'งานสอน',
      cap: 900,
      sort_order: 1,
      sections: [
        section(1, '1.1', [item(11, 'นักศึกษา < 100 คน', { unit: 'credit', counts_teaching_credit: true })]),
        section(2, '1.4', [item(21, 'เป็นอาจารย์ที่ปรึกษา')]),
      ],
    },
    {
      id: 2,
      version_id: 1,
      code: '2',
      name_th: 'งานวิชาการ',
      cap: 900,
      sort_order: 2,
      sections: [
        // The rubric lists Q1 first, the form numbers it 2 (after Tier 1)
        section(3, '2.3.1', [item(31, 'บทความวิจัย Q1', { uses_participation: true })]),
        section(4, '9.9', [item(41, 'ข้อที่แบบฟอร์มไม่มี')]),
      ],
    },
    {
      id: 3,
      version_id: 1,
      code: '4',
      name_th: 'งานบริการ',
      cap: 300,
      sort_order: 3,
      sections: [section(5, '4.1.1', [item(51, 'ประธาน/เลขานุการ'), item(52, 'คณะทำงาน')])],
    },
  ],
} as RubricForm;

let order = 0;
function entry(itemId: number, extra: Partial<Entry>): Entry {
  order += 1;
  return {
    id: `00000000-0000-0000-0000-${String(order).padStart(12, '0')}`,
    submission_id: 's',
    item_id: itemId,
    title: null,
    course_code: null,
    section_no: null,
    student_count: null,
    data_source: 'manual',
    synced_at: null,
    quantity: 1,
    participation_pct: 100,
    weight_applied: 1,
    credits: null,
    score: 0,
    details: null,
    note: null,
    sort_order: order,
    entered_by: 'x',
    confirmed_by_owner: true,
    created_at: '',
    updated_at: '',
    ...extra,
  };
}

const INFO = {
  lecturerName: 'อาจารย์ทดสอบ',
  rankLabel: 'อาจารย์',
  departmentName: 'วิทยาการคอมพิวเตอร์',
  periodText: '1 มกราคม 2569 - 30 มิถุนายน 2569',
  salaryEffectiveOn: '2026-10-01',
  academicYear: 2568,
  semester: 2,
};

test('every block points at input cells: its type, label and quantity cells hold no formula', async () => {
  const workbook = await template();
  for (const block of BLOCKS) {
    const sheet = workbook.getWorksheet(block.sheet);
    assert.ok(sheet, `${block.code}: no sheet ${block.sheet}`);
    if (block.kind === 'score') {
      assert.notEqual(sheet.getCell(block.cell).type, ExcelJS.ValueType.Formula, block.code);
      continue;
    }
    const columns = block.kind === 'rows' ? [block.label, block.quantity, block.type] : [block.type, block.score];
    for (let row = block.rows[0]; row <= block.rows[1]; row += 1) {
      for (const column of columns.filter(Boolean)) {
        assert.notEqual(sheet.getCell(`${column}${row}`).type, ExcelJS.ValueType.Formula, `${block.code} ${column}${row}`);
      }
    }
  }
});

test('lines go into their blocks; hours from credits, the type from the weight, one row per order', async () => {
  const workbook = await template();
  const { notes } = fillWorkbook(
    workbook,
    FORM,
    [
      entry(11, { course_code: 'CS222', section_no: '1', title: 'โครงสร้างข้อมูล', quantity: 3 }),
      entry(21, { title: 'ปัญหาพิเศษ', quantity: 4, weight_applied: 0.2 }),
      entry(31, { title: 'A Q1 paper', participation_pct: 50, weight_applied: 2.25, confirmed_by_owner: false }),
      entry(52, { title: 'คำสั่งที่ 1', quantity: 2, weight_applied: 0.05, note: 'คำสั่ง 12/2568' }),
      entry(41, { title: 'อย่างอื่น', score: 10 }),
    ],
    INFO
  );

  const summary = workbook.getWorksheet('สรุปคะแนนคณาจารย์ทั่วไป')!;
  assert.equal(summary.getCell('B6').value, 'อาจารย์ทดสอบ');
  assert.equal(summary.getCell('B7').value, 'วิทยาการคอมพิวเตอร์');
  assert.equal(summary.getCell('C13').type, ExcelJS.ValueType.Formula, 'the summary keeps its formulas');

  const teaching = workbook.getWorksheet('งานสอน')!;
  assert.equal(teaching.getCell('D8').value, 'CS222 ตอน 1 โครงสร้างข้อมูล');
  assert.equal(teaching.getCell('E8').value, 45, '3 credits of lecture are 45 hours');
  assert.equal(teaching.getCell('F8').value, 1);
  assert.equal(teaching.getCell('E47').value, 4, 'a quantity column takes the count');
  assert.equal(teaching.getCell('F47').value, 1, 'weight 0.2 is type 1 of 1.4');

  const academic = workbook.getWorksheet('งานวิชาการ')!;
  assert.equal(academic.getCell('C30').value, 'A Q1 paper');
  assert.equal(academic.getCell('D30').value, 50);
  assert.equal(academic.getCell('E30').value, 2, 'weight 2.25 is Q1, type 2 on the form');
  assert.equal(academic.getCell('H30').value, '(รออาจารย์ยืนยัน)');

  const service = workbook.getWorksheet('งานบริการ')!;
  for (const row of [6, 7]) {
    assert.equal(service.getCell(`E${row}`).value, 2, `order ${row - 5} is a working-group member`);
    assert.equal(service.getCell(`H${row}`).value, 'คำสั่งที่ 1 คำสั่ง 12/2568');
  }
  assert.equal(service.getCell('E8').value, null, 'a quantity of 2 takes two rows, no more');

  assert.equal(notes.length, 1);
  assert.match(notes[0], /9\.9/);
  assert.ok(workbook.getWorksheet('หมายเหตุจากระบบ'));
});

test('a line that does not fit in its block is a note, not a row past the block', async () => {
  const workbook = await template();
  const { notes } = fillWorkbook(workbook, FORM, [entry(52, { title: 'คำสั่ง', quantity: 21, weight_applied: 0.05 })], INFO);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /แถวในแบบฟอร์มไม่พอ/);
  assert.equal(workbook.getWorksheet('งานบริการ')!.getCell('E6').value, null);
});
