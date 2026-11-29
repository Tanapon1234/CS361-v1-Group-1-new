import type { ScheduleSlot, TeachingOffering } from '../types/backend';

/** weekday 1 = Monday ... 7 = Sunday, the backend's numbering */
export const WEEKDAYS: Record<number, { short: string; long: string }> = {
  1: { short: 'จ.', long: 'จันทร์' },
  2: { short: 'อ.', long: 'อังคาร' },
  3: { short: 'พ.', long: 'พุธ' },
  4: { short: 'พฤ.', long: 'พฤหัสบดี' },
  5: { short: 'ศ.', long: 'ศุกร์' },
  6: { short: 'ส.', long: 'เสาร์' },
  7: { short: 'อา.', long: 'อาทิตย์' },
};

/** Muted course colours, the first five the same as the summary's category colours */
export const COURSE_COLOURS = ['#a8344d', '#3c6e8f', '#b1863f', '#5e7f45', '#8a6f5c', '#6b5b95', '#2f7f7a', '#9a5b7a'];

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export interface TermGroup {
  key: string;
  year: number;
  term: number | null;
  items: TeachingOffering[];
}

export function termKeyOf(offering: Pick<TeachingOffering, 'academic_year' | 'term'>): string {
  return `${offering.academic_year}-${offering.term ?? 0}`;
}

/** Newest year first, the latest term first inside a year, "no term" last; courses by code */
export function termGroups(offerings: TeachingOffering[]): TermGroup[] {
  const ordered = [...offerings].sort(
    (a, b) =>
      b.academic_year - a.academic_year ||
      (b.term ?? -1) - (a.term ?? -1) ||
      a.course_code.localeCompare(b.course_code) ||
      (a.section_no ?? '').localeCompare(b.section_no ?? ''),
  );
  const groups = new Map<string, TermGroup>();
  for (const offering of ordered) {
    const key = termKeyOf(offering);
    const group = groups.get(key) ?? { key, year: offering.academic_year, term: offering.term, items: [] };
    group.items.push(offering);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The requested term when it exists, else the newest term that has a schedule, else the newest */
export function pickTerm(groups: TermGroup[], requested: string | undefined): TermGroup | undefined {
  return (
    groups.find((group) => group.key === requested) ??
    groups.find((group) => group.items.some((offering) => offering.schedule.length > 0)) ??
    groups[0]
  );
}

export interface TimetableBlock {
  offering: TeachingOffering;
  slot: ScheduleSlot;
  colour: string;
  /** Position inside the day row, as fractions of the time range */
  left: number;
  width: number;
  /** Slots that overlap on one day share the row in lanes */
  lane: number;
  lanes: number;
}

export interface Timetable {
  days: number[];
  /** Range shown, in minutes from midnight, and the tick marks inside it */
  start: number;
  end: number;
  ticks: number[];
  rows: { day: number; blocks: TimetableBlock[] }[];
}

const TICK = 90; // Thai university periods: 08:00, 09:30, 11:00, 12:30 ...
const DAY_START = 8 * 60;
const DAY_END = 17 * 60;

export function colourOf(index: number): string {
  return COURSE_COLOURS[index % COURSE_COLOURS.length];
}

/**
 * The week of one term: Monday to Friday always, Saturday and Sunday only when a course
 * meets then. The time range is 08:00-17:00, stretched in 90-minute steps to fit every slot.
 */
export function timetableOf(offerings: TeachingOffering[]): Timetable {
  const slots = offerings.flatMap((offering, index) =>
    offering.schedule.map((slot) => ({ offering, slot, colour: colourOf(index) })),
  );
  let start = DAY_START;
  let end = DAY_END;
  for (const { slot } of slots) {
    while (minutesOf(slot.start) < start) start -= TICK;
    while (minutesOf(slot.end) > end) end += TICK;
  }
  start = Math.max(0, start);
  end = Math.min(24 * 60, end);
  const ticks: number[] = [];
  for (let tick = start; tick <= end; tick += TICK) ticks.push(tick);

  const weekend = [6, 7].filter((day) => slots.some(({ slot }) => slot.weekday === day));
  const days = [1, 2, 3, 4, 5, ...weekend];
  const span = end - start;
  const rows = days.map((day) => {
    const ofDay = slots
      .filter(({ slot }) => slot.weekday === day)
      .sort((a, b) => minutesOf(a.slot.start) - minutesOf(b.slot.start));
    // greedy lanes: a slot goes in the first lane whose last slot has ended
    const laneEnds: number[] = [];
    const placed = ofDay.map((entry) => {
      const from = minutesOf(entry.slot.start);
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= from);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = minutesOf(entry.slot.end);
      return { ...entry, lane };
    });
    const lanes = Math.max(1, laneEnds.length);
    return {
      day,
      blocks: placed.map(({ offering, slot, colour, lane }) => ({
        offering,
        slot,
        colour,
        left: (minutesOf(slot.start) - start) / span,
        width: (minutesOf(slot.end) - minutesOf(slot.start)) / span,
        lane,
        lanes,
      })),
    };
  });
  return { days, start, end, ticks, rows };
}

/** Hours of class a week, for the card footer */
export function weeklyHours(slots: ScheduleSlot[]): number {
  return slots.reduce((sum, slot) => sum + (minutesOf(slot.end) - minutesOf(slot.start)) / 60, 0);
}
