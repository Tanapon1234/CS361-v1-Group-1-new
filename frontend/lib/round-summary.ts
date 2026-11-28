import type { LecturerWork, SubmissionStatus, WorkEntry, WorkPublication, WorkRound } from '@/types/backend';

/** ผลที่อนุมัติแล้ว: the sheet's score no longer changes */
const FINAL = new Set<SubmissionStatus>(['dept_approved', 'sent_to_faculty']);
export const isFinal = (status: SubmissionStatus) => FINAL.has(status);

export type StatusFilter = 'all' | 'approved';

export interface SummaryFilters {
  status: StatusFilter;
  yearFrom?: number;
  yearTo?: number;
  /** rubric_category.code; narrows the chart and the lists, never the minimums */
  category?: string;
}

/** When a round stops taking sheets: its due date, else the end of its period */
export const deadlineOf = (round: WorkRound) => round.submit_due_at ?? round.period_end;

/** Rounds the filters keep, oldest first (ready to draw left to right) */
export function filterRounds(rounds: WorkRound[], filters: SummaryFilters): WorkRound[] {
  return rounds
    .filter(
      (round) =>
        (filters.yearFrom === undefined || round.academic_year >= filters.yearFrom) &&
        (filters.yearTo === undefined || round.academic_year <= filters.yearTo) &&
        (filters.status === 'all' || (round.submission !== null && isFinal(round.submission.status))),
    )
    .sort(
      (a, b) =>
        a.academic_year - b.academic_year ||
        (a.semester ?? 0) - (b.semester ?? 0) ||
        a.period_start.localeCompare(b.period_start),
    );
}

/**
 * The round the page opens on: the open round that closes soonest (even without a sheet, so
 * "not started" shows), else the newest round with a sheet.
 */
export function defaultRound(rounds: WorkRound[]): WorkRound | undefined {
  const open = rounds.filter((round) => round.is_open).sort((a, b) => deadlineOf(a).localeCompare(deadlineOf(b)));
  if (open.length > 0) return open[0];
  return [...rounds].reverse().find((round) => round.submission !== null);
}

/** The newest round before `round` that has a sheet, for "compared with last round" */
export function previousRound(rounds: WorkRound[], round: WorkRound): WorkRound | undefined {
  const index = rounds.findIndex((r) => r.round_id === round.round_id);
  return rounds
    .slice(0, Math.max(index, 0))
    .reverse()
    .find((r) => r.submission !== null);
}

export interface Shortfall {
  /** Capped points still missing for min_required; 0 when met */
  points: number;
  /** Teaching credits still missing; 0 when met */
  credits: number;
}

export function shortfallOf(round: WorkRound): Shortfall | undefined {
  const sheet = round.submission;
  if (!sheet) return undefined;
  return {
    points: Math.max(0, round.min_required - sheet.capped_total),
    credits: Math.max(0, round.min_teaching_credits - sheet.teaching_credits),
  };
}

/** Entries grouped by category, in the order the API sends them, for one round */
export function entriesOfRound(work: LecturerWork, roundId: number) {
  const groups = new Map<string, { code: string; name: string; entries: WorkEntry[] }>();
  for (const year of work.years) {
    for (const category of year.categories) {
      for (const entry of category.entries) {
        if (entry.round_id !== roundId) continue;
        const group = groups.get(category.code) ?? { code: category.code, name: category.name_th, entries: [] };
        group.entries.push(entry);
        groups.set(category.code, group);
      }
    }
  }
  return [...groups.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** Publications of an academic year, and the ones no entry (in any round) claims yet */
export function publicationsOfYear(work: LecturerWork, academicYear: number) {
  const claimed = new Set(
    work.years.flatMap((y) => y.categories.flatMap((c) => c.entries.map((e) => e.publication_id))),
  );
  const all: WorkPublication[] = work.years.find((y) => y.academic_year === academicYear)?.publications ?? [];
  return { all, unclaimed: all.filter((p) => !claimed.has(p.publication_id)) };
}

/** Every category the rounds' rubrics have, by code, so a category keeps its colour everywhere */
export function categoriesOf(rounds: WorkRound[]): { code: string; name: string }[] {
  const names = new Map<string, string>();
  for (const round of rounds) {
    for (const category of round.submission?.categories ?? []) {
      if (!names.has(category.code)) names.set(category.code, category.name_th);
    }
  }
  return [...names]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/**
 * One shade per category code, darkest first, so the stacked bars read as one quiet block and
 * colour is left for what needs attention (the minimum and what is missing, in the brand red)
 */
const SHADES: Record<string, string> = {
  '1': '#2b2627',
  '2': '#5f595b',
  '3': '#8e888a',
  '4': '#b6b1b2',
  '5': '#d6d2d3',
};
export function categoryColor(code: string): string {
  return SHADES[code] ?? '#a19b9d';
}

export function roundLabel(round: Pick<WorkRound, 'academic_year' | 'semester'>): string {
  return round.semester ? `${round.academic_year}/${round.semester}` : String(round.academic_year);
}
