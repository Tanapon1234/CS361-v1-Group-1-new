// Run: node --test lib/round-summary.test.ts (Node strips the types)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LecturerWork, SubmissionStatus, WorkRound } from '../types/backend';
import { defaultRound, filterRounds, previousRound, publicationsOfYear, shortfallOf } from './round-summary.ts';

function round(
  id: number,
  year: number,
  options: { open?: boolean; due?: string | null; status?: SubmissionStatus; total?: number; credits?: number } = {},
): WorkRound {
  return {
    round_id: id,
    name_th: `รอบ ${year}`,
    academic_year: year,
    semester: null,
    period_start: `${year - 543}-08-01`,
    period_end: `${year - 542}-07-31`,
    submit_due_at: options.due ?? null,
    is_open: options.open ?? false,
    min_required: 650,
    min_teaching_credits: 6,
    overall_cap: 2000,
    submission: options.status
      ? {
          submission_id: `s${id}`,
          status: options.status,
          categories: [],
          raw_total: options.total ?? 0,
          capped_total: options.total ?? 0,
          teaching_credits: options.credits ?? 0,
        }
      : null,
  };
}

test('rounds come oldest first, and "approved only" keeps final sheets', () => {
  const rounds = [
    round(3, 2569, { status: 'draft' }),
    round(1, 2567, { status: 'sent_to_faculty' }),
    round(2, 2568, { status: 'dept_approved' }),
    round(4, 2570),
  ];
  assert.deepEqual(
    filterRounds(rounds, { status: 'all' }).map((r) => r.round_id),
    [1, 2, 3, 4],
  );
  assert.deepEqual(
    filterRounds(rounds, { status: 'approved' }).map((r) => r.round_id),
    [1, 2],
  );
  assert.deepEqual(
    filterRounds(rounds, { status: 'all', yearFrom: 2568, yearTo: 2569 }).map((r) => r.round_id),
    [2, 3],
  );
});

test('the page opens on the open round that closes soonest, even without a sheet', () => {
  const rounds = [
    round(1, 2567, { status: 'sent_to_faculty' }),
    round(2, 2568, { open: true, due: '2026-12-31T00:00:00Z', status: 'draft' }),
    round(3, 2569, { open: true, due: '2026-12-15T00:00:00Z' }),
  ];
  assert.equal(defaultRound(rounds)?.round_id, 3);
  // no open round: the newest round with a sheet
  assert.equal(defaultRound([round(1, 2567, { status: 'draft' }), round(2, 2568)])?.round_id, 1);
  assert.equal(defaultRound([]), undefined);
});

test('a round without a due date closes at the end of its period', () => {
  const rounds = [
    round(1, 2568, { open: true, due: '2027-12-31T00:00:00Z' }),
    round(2, 2569, { open: true }), // period ends 2027-07-31
  ];
  assert.equal(defaultRound(rounds)?.round_id, 2);
});

test('the previous round is the newest earlier one that has a sheet', () => {
  const rounds = [round(1, 2566, { status: 'draft' }), round(2, 2567), round(3, 2568, { status: 'draft' })];
  assert.equal(previousRound(rounds, rounds[2])?.round_id, 1);
  assert.equal(previousRound(rounds, rounds[0]), undefined);
});

test('the shortfall is what is missing for each minimum, never negative', () => {
  assert.deepEqual(shortfallOf(round(1, 2568, { status: 'draft', total: 610, credits: 3 })), {
    points: 40,
    credits: 3,
  });
  assert.deepEqual(shortfallOf(round(1, 2568, { status: 'draft', total: 900, credits: 9 })), {
    points: 0,
    credits: 0,
  });
  assert.equal(shortfallOf(round(1, 2568)), undefined);
});

test('a publication counts as claimed when any entry in any round links it', () => {
  const entry = (publication_id: number | null, round_id: number) => ({
    entry_id: `e${round_id}`,
    submission_id: 's',
    submission_status: 'draft' as const,
    round_id,
    round_name_th: '',
    academic_year: 2568,
    semester: null,
    section_code: '2.3.1',
    section_name_th: '',
    item_label_th: '',
    title: null,
    course_code: null,
    quantity: 1,
    score: 1,
    evidence_count: 0,
    publication_id,
  });
  const publication = (publication_id: number) => ({
    publication_id,
    title: `p${publication_id}`,
    publication_year: 2025,
    academic_year: 2568,
    venue: null,
    doi: null,
    author_order: 1,
    verification_status: 'verified' as const,
  });
  const work = {
    years: [
      {
        academic_year: 2568,
        categories: [{ code: '2', name_th: '', entries: [entry(7, 2)], total_score: 1 }],
        publications: [publication(7), publication(8)],
        total_score: 1,
      },
      {
        academic_year: 2569,
        categories: [{ code: '2', name_th: '', entries: [entry(8, 3)], total_score: 1 }],
        publications: [],
        total_score: 1,
      },
    ],
  } as unknown as LecturerWork;
  const { all, unclaimed } = publicationsOfYear(work, 2568);
  assert.equal(all.length, 2);
  assert.deepEqual(unclaimed, []);
  assert.deepEqual(
    publicationsOfYear({ ...work, years: [work.years[0]] } as LecturerWork, 2568).unclaimed.map(
      (p) => p.publication_id,
    ),
    [8],
  );
});

test('insights name the heaviest category, the cuts and the biggest move', async () => {
  const { insightsOf, categoryChanges } = await import('./round-summary.ts');
  const sheet = (categories: [string, number, number][]) => ({
    ...round(2, 2568, { status: 'draft' }),
    submission: {
      submission_id: 's',
      status: 'draft' as const,
      raw_total: 0,
      capped_total: 0,
      teaching_credits: 0,
      categories: categories.map(([code, raw, capped]) => ({
        code,
        name_th: `หมวด ${code}`,
        cap: 900,
        raw_score: raw,
        capped_score: capped,
        cuts: [],
      })),
    },
  });
  const before = sheet([
    ['1', 200, 200],
    ['2', 0, 0],
  ]);
  const now = sheet([
    ['1', 1153, 333],
    ['2', 600, 600],
  ]);
  const insights = insightsOf(now, before);
  assert.equal(insights.top?.code, '2');
  assert.equal(Math.round((insights.top?.share ?? 0) * 100), 64);
  assert.deepEqual(
    insights.overCap.map((c) => [c.code, c.lost]),
    [['1', 820]],
  );
  assert.deepEqual([insights.biggestMove?.code, insights.biggestMove?.diff], ['2', 600]);
  assert.deepEqual(
    [...(categoryChanges(now, before) ?? [])],
    [
      ['1', 133],
      ['2', 600],
    ],
  );
  assert.equal(insightsOf(now).biggestMove, undefined);
});
