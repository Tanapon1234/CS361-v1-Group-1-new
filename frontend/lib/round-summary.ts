import type {
  LecturerWork,
  SubmissionStatus,
  WorkEntry,
  WorkPublication,
  WorkRound,
  WorkRoundCut,
} from '@/types/backend';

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
 * One muted colour per category code, fixed so the chart, the legend and the lists agree.
 * Kept dusty on purpose so five of them sit together without shouting; the brand red stays
 * for the minimum and what is missing.
 */
const PALETTE: Record<string, string> = {
  '1': '#a8344d',
  '2': '#3c6e8f',
  '3': '#b1863f',
  '4': '#5e7f45',
  '5': '#8a6f5c',
};
export function categoryColor(code: string): string {
  return PALETTE[code] ?? '#8e888a';
}

export function roundLabel(round: Pick<WorkRound, 'academic_year' | 'semester'>): string {
  return round.semester ? `${round.academic_year}/${round.semester}` : String(round.academic_year);
}

/** Capped score per category code in a round's sheet */
function cappedByCode(round?: WorkRound): Map<string, number> {
  return new Map((round?.submission?.categories ?? []).map((c) => [c.code, c.capped_score]));
}

/** Change of each category's capped score from `previous` (codes missing there count as 0) */
export function categoryChanges(round: WorkRound, previous?: WorkRound): Map<string, number> | undefined {
  if (!round.submission || !previous?.submission) return undefined;
  const before = cappedByCode(previous);
  return new Map(round.submission.categories.map((c) => [c.code, c.capped_score - (before.get(c.code) ?? 0)]));
}

export interface RoundInsights {
  /** The category that gave the most capped points, and its share of the capped categories */
  top?: { code: string; name: string; share: number };
  /** Categories whose raw score was cut by a cap, most cut first */
  overCap: { code: string; name: string; lost: number; cuts: WorkRoundCut[] }[];
  /** The category whose capped score moved most since the previous round with a sheet */
  biggestMove?: { code: string; name: string; diff: number; from: string };
}

/** The three things a lecturer asks of a round: where the work went, what was cut, what moved */
export function insightsOf(round: WorkRound, previous?: WorkRound): RoundInsights {
  const categories = round.submission?.categories ?? [];
  const sum = categories.reduce((s, c) => s + c.capped_score, 0);
  const topCategory = [...categories].sort((a, b) => b.capped_score - a.capped_score)[0];
  const changes = categoryChanges(round, previous);
  const moves = changes
    ? [...changes].filter(([, diff]) => diff !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    : [];
  const nameOf = (code: string) => categories.find((c) => c.code === code)?.name_th ?? code;
  return {
    top:
      topCategory && topCategory.capped_score > 0 && sum > 0
        ? { code: topCategory.code, name: topCategory.name_th, share: topCategory.capped_score / sum }
        : undefined,
    overCap: categories
      .filter((c) => c.raw_score > c.capped_score)
      .map((c) => ({ code: c.code, name: c.name_th, lost: c.raw_score - c.capped_score, cuts: c.cuts ?? [] }))
      .sort((a, b) => b.lost - a.lost),
    biggestMove:
      moves.length > 0 && previous
        ? { code: moves[0][0], name: nameOf(moves[0][0]), diff: moves[0][1], from: roundLabel(previous) }
        : undefined,
  };
}

/** One cap that cut points, in words: "ข้อ 1.4 ซีเนียร์โปรเจก เพดาน 200 ทำได้ 1,020" */
export function cutText(cut: WorkRoundCut): string {
  const n = (value: number) => Math.round(value).toLocaleString('th-TH');
  const where = cut.level === 'section' ? `ข้อ ${cut.code} ${cut.name_th}` : `ทั้งหมวด`;
  return `${where} เพดาน ${n(cut.cap)} ทำได้ ${n(cut.before_cap)}`;
}
