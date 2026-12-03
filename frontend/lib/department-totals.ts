import type { DepartmentReport, RoundReport, SubmissionStatus } from '@/types/backend';

/**
 * Department totals by academic year (#413). Both department pages read one row per lecturer and
 * year, then add those rows up, so a year's total is always the sum of the rows listed under it.
 */

export interface TotalsCategory {
  code: string;
  name: string;
}

/** One lecturer in one year: capped score per category, and the sum of those */
export interface ScoreRow {
  year: number;
  round: string;
  lecturerId: string;
  name: string;
  status: SubmissionStatus | null;
  scores: Record<string, number>;
  total: number;
}

export interface YearTotal {
  year: number;
  people: number;
  scores: Record<string, number>;
  total: number;
}

const add = (a: number, b: number) => Math.round((a + b) * 100) / 100;

/** A row whose total is the sum of its categories (the department report has no sheet total) */
function rowOf(base: Omit<ScoreRow, 'total'>): ScoreRow {
  return { ...base, total: Object.values(base.scores).reduce(add, 0) };
}

/** Rows from round reports (every sheet in the round, drafts included, as the overview shows) */
export function fromRoundReports(reports: RoundReport[]): { categories: TotalsCategory[]; rows: ScoreRow[] } {
  const categories = new Map<string, string>();
  const rows: ScoreRow[] = [];
  for (const report of reports) {
    for (const row of report.rows) {
      const scores: Record<string, number> = {};
      for (const category of row.categories ?? []) {
        categories.set(category.code, category.name_th);
        scores[category.code] = category.capped_score;
      }
      // The sheet's own total: the whole-sheet cap can make it less than its categories' sum
      rows.push({
        year: report.round.academic_year,
        round: report.round.name_th,
        lecturerId: row.lecturer_id,
        name: row.name_th,
        status: row.status,
        scores,
        total: row.capped_total,
      });
    }
  }
  return { categories: sortCategories(categories), rows: sortRows(rows) };
}

/** Rows from the department report (the frozen totals of submitted sheets), one per lecturer and year */
export function fromDepartmentReport(report: DepartmentReport): { categories: TotalsCategory[]; rows: ScoreRow[] } {
  const categories = new Map<string, string>();
  const byKey = new Map<string, Omit<ScoreRow, 'total'>>();
  for (const row of report.rows) {
    categories.set(row.category_code, row.category_name_th);
    const key = `${row.academic_year}:${row.lecturer_id}`;
    const current = byKey.get(key) ?? {
      year: row.academic_year,
      round: `ปีการศึกษา ${row.academic_year}`,
      lecturerId: row.lecturer_id,
      name: row.name_th,
      status: null,
      scores: {},
    };
    current.scores[row.category_code] = add(current.scores[row.category_code] ?? 0, row.capped_score);
    byKey.set(key, current);
  }
  return { categories: sortCategories(categories), rows: sortRows([...byKey.values()].map(rowOf)) };
}

/**
 * Year by year, newest first: how many lecturers have data, and the sum per category. Years in
 * `include` are listed even with no data, so an empty year shows as 0 instead of going missing.
 */
export function yearTotals(rows: ScoreRow[], categories: TotalsCategory[], include: number[] = []): YearTotal[] {
  const empty = (year: number): YearTotal => ({
    year,
    people: 0,
    scores: Object.fromEntries(categories.map((c) => [c.code, 0])),
    total: 0,
  });
  const years = new Map<number, YearTotal>(include.map((year) => [year, empty(year)]));
  for (const row of rows) {
    const year = years.get(row.year) ?? empty(row.year);
    year.people += 1;
    for (const category of categories) year.scores[category.code] = add(year.scores[category.code], row.scores[category.code] ?? 0);
    year.total = add(year.total, row.total);
    years.set(row.year, year);
  }
  return [...years.values()].sort((a, b) => b.year - a.year);
}

function sortCategories(categories: Map<string, string>): TotalsCategory[] {
  return [...categories]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.code.localeCompare(b.code, 'th', { numeric: true }));
}

function sortRows(rows: ScoreRow[]): ScoreRow[] {
  return rows.sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'th'));
}

/** Who has no data in which years, one line per lecturer (instead of the same names under every year) */
export function missingByLecturer(missing: DepartmentReport['missing']): { name: string; years: number[] }[] {
  const people = new Map<string, { name: string; years: number[] }>();
  for (const row of missing) {
    const person = people.get(row.lecturer_id) ?? { name: row.name_th, years: [] };
    person.years.push(row.academic_year);
    people.set(row.lecturer_id, person);
  }
  return [...people.values()]
    .map((person) => ({ ...person, years: person.years.sort((a, b) => b - a) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}
