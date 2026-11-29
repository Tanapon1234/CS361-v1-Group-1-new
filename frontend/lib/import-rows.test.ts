// Run: node --test lib/import-rows.test.ts (Node strips the types)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Entry, RubricForm, TeachingOffering } from '../types/backend';
import { parseCsv, toCsv } from './csv.ts';
import {
  entriesCsv,
  entriesTemplateCsv,
  departmentOfferingsCsv,
  offeringsCsv,
  planDepartmentOfferings,
  ownerRows,
  planEntries,
  planOfferings,
  readSchedule,
} from './import-rows.ts';

test('csv: quotes, doubled quotes, commas and line breaks inside a field, CRLF and a BOM', () => {
  const text = '﻿a,b,c\r\n"x, y","say ""hi""","two\nlines"\r\n\r\n,,\r\n1,2,3';
  assert.deepEqual(parseCsv(text), [
    ['a', 'b', 'c'],
    ['x, y', 'say "hi"', 'two\nlines'],
    ['1', '2', '3'],
  ]);
});

test('csv: what toCsv writes parses back to the same cells', () => {
  const rows = [
    ['ชื่อ', 'จำนวน'],
    ['วิชา, ภาค 1', '3'],
    ['"quoted"', ''],
  ];
  const text = toCsv(rows);
  assert.ok(text.startsWith('﻿'));
  assert.deepEqual(parseCsv(text), [rows[0], rows[1], ['"quoted"', '']]);
});

test('schedule: Thai and English weekdays, dots in times, a room, and a bad piece', () => {
  assert.deepEqual(readSchedule('จ. 9.30-12:30 SC3006; Wed 13:30-15:00'), [
    { weekday: 1, start: '09:30', end: '12:30', room: 'SC3006' },
    { weekday: 3, start: '13:30', end: '15:00', room: null },
  ]);
  assert.equal(readSchedule('พฤหัสบดี 15:00-13:00'), 'พฤหัสบดี 15:00-13:00');
  assert.equal(readSchedule('someday 9:00-10:00'), 'someday 9:00-10:00');
});

const A = { id: '4560fb71-df10-42d0-a6d1-cd879e73d3f2', name: 'อาจารย์ ก' };
const B = { id: '0b1e2c3d-0000-4000-8000-000000000002', name: 'อาจารย์ ข' };

const offering = (code: string, section: string | null, term = 1): TeachingOffering => ({
  id: code,
  lecturer_id: 'l',
  academic_year: 2568,
  term,
  course_code: code,
  section_no: section,
  title: 'วิชา',
  student_count: 40,
  credits: 3,
  schedule: [{ weekday: 2, start: '13:30:00', end: '15:00:00', room: 'LC5' }],
  entered_by: 'l',
  confirmed_by_owner: true,
  created_at: '',
  updated_at: '',
});

test('offerings: ready, already there, repeated in the file, and broken rows', () => {
  const csv = [
    'ปีการศึกษา,ภาคเรียน,รหัสวิชา,ตอนเรียน,ชื่อวิชา,จำนวนนักศึกษา,หน่วยกิตสอน,ตารางเวลา',
    '2568,1,cs361,1,Software,45,3,จ. 9:30-12:30',
    '2568,1,CS101,,Intro,,,',
    '2568,ฤดูร้อน,CS200,2,,,,',
    '2568,1,CS361,1,Again,,,',
    'abc,4,,,,-1,x,someday',
  ].join('\n');
  const { rows, missing } = planOfferings(csv, [offering('CS101', null)], A);
  assert.deepEqual(missing, []);
  assert.deepEqual(
    rows.map((r) => r.state),
    ['ready', 'exists', 'ready', 'exists', 'error'],
  );
  assert.equal(rows[0].body?.course_code, 'CS361');
  assert.deepEqual(rows[0].body?.schedule, [{ weekday: 1, start: '09:30', end: '12:30', room: null }]);
  assert.equal(rows[2].body?.term, 3);
  assert.equal(rows[4].line, 6);
  assert.match(rows[4].note ?? '', /ปีการศึกษา.*ภาคเรียน.*รหัสวิชา.*จำนวนนักศึกษา.*หน่วยกิต.*ตารางเวลา/);
});

test('offerings: field names work as headers too, and a missing required column stops the import', () => {
  assert.equal(planOfferings('academic_year,term,course_code\n2568,2,CS1', [], A).rows[0].state, 'ready');
  assert.deepEqual(planOfferings('ปีการศึกษา,รหัสวิชา\n2568,CS1', [], A).missing, ['ภาคเรียน']);
});

test('offerings: an export imports back as all already there, an offering without a term too', () => {
  const existing = [offering('CS361', '1'), offering('CS362', null, 2), { ...offering('CS100', '1'), term: null }];
  const { rows } = planOfferings(offeringsCsv(existing, A), existing, A);
  assert.deepEqual(
    rows.map((r) => r.state),
    ['exists', 'exists', 'exists'],
  );
});

/** The item fields the import reads, as the API returns them for an item with no special rule */
const plainItem = { is_active: true, field_schema: null, tier_min: null, tier_max: null, uses_participation: true };

const form = {
  id: 1,
  code: 'R1',
  categories: [
    {
      id: 1,
      code: '1',
      sections: [
        {
          id: 10,
          code: '1.1',
          items: [
            { id: 100, label_th: 'สอนบรรยาย', ...plainItem },
            { id: 101, label_th: 'เลิกใช้', ...plainItem, is_active: false },
          ],
          children: [
            {
              id: 11,
              code: '1.1.1',
              items: [
                {
                  id: 110,
                  label_th: 'ทุนวิจัย',
                  ...plainItem,
                  field_schema: { amount: { type: 'money', required: true } },
                },
              ],
              children: [],
            },
          ],
        },
      ],
    },
  ],
} as unknown as RubricForm;

test('entries: template rows left blank are skipped, filled ones are checked against the rubric', () => {
  const template = entriesTemplateCsv(form, A);
  // the item that needs an amount comes with "amount=" ready to fill in
  assert.match(template, /ทุนวิจัย,,,,,,,,,amount=\r\n/);
  const plain = planEntries(template, form, [], A);
  assert.deepEqual(
    plain.rows.map((r) => r.state),
    ['skip', 'skip'],
  );

  const csv = [
    'รหัสข้อ,จำนวน,ชื่อเรื่อง,สัดส่วนการมีส่วนร่วม (%),ข้อมูลเพิ่มเติม',
    '100,3,CS361,,',
    '101,1,,,',
    '999,1,,,',
    '110,1,ทุน A,50,',
    '110,1,ทุน B,50,"{""amount"": 50000}"',
    '110,1,ทุน C,50,"amount=1,200"',
    '100,0,,120,{bad',
  ].join('\n');
  const { rows } = planEntries(csv, form, [], A);
  assert.deepEqual(
    rows.map((r) => r.state),
    ['ready', 'error', 'error', 'error', 'ready', 'ready', 'error'],
  );
  assert.equal(rows[0].body?.participation_pct, 100);
  assert.equal(rows[0].label, '1.1 สอนบรรยาย');
  assert.match(rows[3].note ?? '', /amount/);
  assert.deepEqual(rows[4].body?.details, { amount: 50000 });
  assert.deepEqual(rows[5].body?.details, { amount: 1200 });
  assert.match(rows[6].note ?? '', /จำนวน.*สัดส่วน.*อ่านไม่ได้/);
});

test('entries: the item rules the backend checks show in the preview', () => {
  const tiered = structuredClone(form);
  Object.assign(tiered.categories[0].sections[0].items[0], {
    tier_min: 0,
    tier_max: 99,
    uses_participation: false,
    field_schema: { hours: { type: 'int', required: true } },
  });
  const csv = [
    'รหัสข้อ,จำนวน,จำนวนนักศึกษา,สัดส่วนการมีส่วนร่วม (%),ข้อมูลเพิ่มเติม',
    '100,1,,,hours=45',
    '100,1,120,50,hours=45; extra=1',
    '100,1,40,,hours=45',
  ].join('\n');
  const { rows } = planEntries(csv, tiered, [], A);
  assert.deepEqual(
    rows.map((r) => r.state),
    ['error', 'error', 'ready'],
  );
  assert.match(rows[0].note ?? '', /จำนวนนักศึกษา \(0–99 คน\)/);
  assert.match(rows[1].note ?? '', /120 ไม่อยู่ในช่วง.*100%.*ไม่มีช่อง extra/);
  assert.deepEqual(rows[2].body?.details, { hours: 45 });
});

test('entries: an export imports back as all already there', () => {
  const entry = {
    item_id: 100,
    title: 'CS361',
    quantity: 3,
    participation_pct: 100,
    course_code: 'CS361',
    section_no: '1',
    student_count: 40,
    credits: 3,
    note: null,
    details: null,
  } as unknown as Entry;
  const { rows } = planEntries(entriesCsv(form, [entry], A, { id: 's1', round: 'รอบ 2568' }), form, [entry], A);
  assert.deepEqual(
    rows.map((r) => r.state),
    ['exists'],
  );
});

test('owner: an export names its lecturer above the header, and the import checks it', () => {
  const file = offeringsCsv([offering('CS361', '1')], A);
  assert.deepEqual(parseCsv(file).slice(0, 2), [
    ['#อาจารย์', A.name, A.id],
    ['ปีการศึกษา', 'ภาคเรียน', 'รหัสวิชา', 'ตอนเรียน', 'ชื่อวิชา', 'จำนวนนักศึกษา', 'หน่วยกิตสอน', 'ตารางเวลา'],
  ]);

  const own = planOfferings(file, [], A);
  assert.deepEqual(own.fileOwner, { ...A, kind: 'lecturer' });
  assert.equal(own.wrongOwner, false);
  // line numbers count the metadata row, as the spreadsheet shows them
  assert.deepEqual(
    own.rows.map((r) => [r.line, r.state]),
    [[3, 'ready']],
  );

  const other = planOfferings(file, [], B);
  assert.equal(other.wrongOwner, true);
  assert.deepEqual(other.fileOwner, { ...A, kind: 'lecturer' });
  assert.deepEqual(other.rows, []);
});

test('owner: a sheet file carries the sheet row too; Excel padding and upper-case ids still match', () => {
  const sheet = entriesTemplateCsv(form, A, { id: 's1', round: 'รอบ 2568' });
  assert.deepEqual(parseCsv(sheet)[1], ['#ใบภาระงาน', 'รอบ 2568', 's1']);
  assert.equal(planEntries(sheet, form, [], B).wrongOwner, true);

  const padded = toCsv([
    [...ownerRows({ ...A, id: A.id.toUpperCase() })[0], '', ''],
    ['รหัสข้อ', 'จำนวน'],
    [100, 1],
  ]);
  const plan = planEntries(padded, form, [], A);
  assert.equal(plan.wrongOwner, false);
  assert.deepEqual(
    plan.rows.map((r) => r.state),
    ['ready'],
  );
});

test('owner: a file with no metadata names no one and still imports', () => {
  const plan = planEntries('รหัสข้อ,จำนวน\n100,1', form, [], B);
  assert.equal(plan.fileOwner, null);
  assert.equal(plan.wrongOwner, false);
  assert.equal(plan.rows[0].line, 2);
  assert.equal(plan.rows[0].state, 'ready');
});

test('department: rows name their lecturer, an export imports back, and the file kinds do not mix', () => {
  const people = [
    { lecturer_id: A.id, name_th: A.name, email: 'a@example.ac.th' },
    { lecturer_id: B.id, name_th: B.name, email: 'b@example.ac.th' },
  ];
  const dept = { id: '1', name: 'สาขาวิทยาการคอมพิวเตอร์' };
  const csv = [
    '#สาขา,สาขาวิทยาการคอมพิวเตอร์,1',
    'อีเมลอาจารย์,ชื่ออาจารย์,ปีการศึกษา,ภาคเรียน,รหัสวิชา,ตอนเรียน',
    'A@example.ac.th,,2568,1,CS361,1',
    ',อาจารย์ ข,2568,1,CS361,1',
    'a@example.ac.th,,2568,1,CS101,',
    'nobody@example.ac.th,,2568,1,CS999,',
  ].join('\n');
  const plan = planDepartmentOfferings(csv, people, [{ ...offering('CS101', null), lecturer_id: A.id }], dept);
  assert.equal(plan.wrongOwner, false);
  assert.deepEqual(
    plan.rows.map((r) => [r.line, r.state]),
    [
      [3, 'ready'],
      [4, 'ready'],
      [5, 'exists'],
      [6, 'error'],
    ],
  );
  assert.equal(plan.rows[0].body?.lecturer_id, A.id);
  assert.equal(plan.rows[1].body?.lecturer_id, B.id);
  assert.match(plan.rows[3].note ?? '', /ไม่พบอาจารย์ nobody@example.ac.th/);

  const offerings = [
    { ...offering('CS361', '1'), lecturer_id: A.id },
    { ...offering('CS362', '2'), lecturer_id: B.id },
  ];
  const exported = departmentOfferingsCsv(people, offerings, dept);
  assert.deepEqual(
    planDepartmentOfferings(exported, people, offerings, dept).rows.map((r) => r.state),
    ['exists', 'exists'],
  );
  // another department's file, or one lecturer's file, is refused; a department file in a lecturer's import too
  assert.equal(planDepartmentOfferings(exported, people, [], { id: '2', name: 'อื่น' }).wrongOwner, true);
  assert.equal(planDepartmentOfferings(offeringsCsv(offerings, A), people, [], dept).wrongOwner, true);
  assert.equal(planOfferings(exported, [], A).wrongOwner, true);
});
