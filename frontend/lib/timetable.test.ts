// Run: node --test lib/timetable.test.ts (Node strips the types)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ScheduleSlot, TeachingOffering } from '../types/backend';
import { pickTerm, termGroups, timetableOf, weeklyHours } from './timetable.ts';

function course(code: string, year: number, term: number | null, schedule: ScheduleSlot[] = []): TeachingOffering {
  return {
    id: `${code}-${year}-${term}`,
    lecturer_id: 'l',
    academic_year: year,
    term,
    course_code: code,
    section_no: null,
    title: null,
    student_count: null,
    credits: null,
    schedule,
    entered_by: 'l',
    confirmed_by_owner: true,
    created_at: '',
    updated_at: '',
  };
}

const slot = (weekday: number, start: string, end: string): ScheduleSlot => ({ weekday, start, end, room: null });

test('terms run newest first, a missing term last inside its year', () => {
  const groups = termGroups([
    course('A', 2571, 1),
    course('B', 2572, null),
    course('C', 2572, 2),
    course('D', 2572, 1),
  ]);
  assert.deepEqual(
    groups.map((group) => group.key),
    ['2572-2', '2572-1', '2572-0', '2571-1'],
  );
});

test('the default term is the newest one with a schedule', () => {
  const groups = termGroups([course('A', 2572, 2), course('B', 2572, 1, [slot(1, '09:30', '11:00')])]);
  assert.equal(pickTerm(groups, undefined)?.key, '2572-1');
  assert.equal(pickTerm(groups, '2572-2')?.key, '2572-2');
  assert.equal(pickTerm(groups, 'nope')?.key, '2572-1');
  assert.equal(pickTerm([], undefined), undefined);
});

test('the week is Monday to Friday, 08:00 to 17:00, unless a slot needs more', () => {
  const plain = timetableOf([course('A', 2572, 1, [slot(2, '13:30', '15:00')])]);
  assert.deepEqual(plain.days, [1, 2, 3, 4, 5]);
  assert.equal(plain.start, 8 * 60);
  assert.equal(plain.end, 17 * 60);

  const wide = timetableOf([course('A', 2572, 1, [slot(6, '07:00', '08:30'), slot(3, '17:00', '19:00')])]);
  assert.deepEqual(wide.days, [1, 2, 3, 4, 5, 6]);
  assert.equal(wide.start, 6 * 60 + 30);
  assert.equal(wide.end, 20 * 60);
});

test('overlapping slots on one day share the row in lanes', () => {
  const table = timetableOf([
    course('A', 2572, 1, [slot(1, '09:30', '11:00')]),
    course('B', 2572, 1, [slot(1, '10:00', '12:30'), slot(1, '11:00', '12:00')]),
  ]);
  const monday = table.rows[0].blocks;
  assert.deepEqual(
    monday.map((block) => [block.offering.course_code, block.lane, block.lanes]),
    [
      ['A', 0, 2],
      ['B', 1, 2],
      ['B', 0, 2],
    ],
  );
  assert.notEqual(monday[0].colour, monday[1].colour);
});

test('weekly hours add up every slot', () => {
  assert.equal(weeklyHours([slot(2, '13:30', '15:00'), slot(4, '13:30', '15:00')]), 3);
});
