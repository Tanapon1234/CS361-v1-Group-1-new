import type {
  FieldSpec,
  Entry,
  RubricForm,
  RubricFormSection,
  RubricItem,
  ScheduleSlot,
  TeachingOffering,
} from '../types/backend';
import { columnIndex, parseCsv, toCsv, type CsvCell } from './csv.ts';
import { WEEKDAYS } from './timetable.ts';

/**
 * Rows of an imported CSV, checked before anything is sent: what each row will create, or why it
 * cannot. `ready` rows go to the backend on confirm; `exists` and `skip` rows are left alone.
 */
export type RowState = 'ready' | 'exists' | 'skip' | 'error';

export interface ImportRow<T> {
  /** The line in the file, header = 1 */
  line: number;
  /** How the row reads in the preview, e.g. "CS361 ตอน 1" */
  label: string;
  detail: string;
  state: RowState;
  /** Why it is not ready (error), or what it matches (exists / skip) */
  note: string | null;
  body: T | null;
}

/** One imported row's outcome after confirming, by its line in the file */
export type ImportOutcome = { line: number; ok: boolean; message: string };

export interface ImportPlan<T> {
  rows: ImportRow<T>[];
  /** A required column the header lacks; nothing imports until it is there */
  missing: string[];
  /** The lecturer the file says it belongs to, or null when it names none (a hand-made file) */
  fileOwner: FileOwner | null;
  /** The file names another lecturer than the one importing; nothing imports */
  wrongOwner: boolean;
}

/** Whose data a file is, as an export writes it above the header */
export interface FileOwner {
  id: string;
  name: string;
  /** A lecturer's file (the default), or a whole department's (staff, many lecturers) */
  kind?: 'lecturer' | 'department';
}

/**
 * Metadata rows go above the header and start with "#": `#อาจารย์,<name>,<lecturer id>`, and for a
 * sheet also `#ใบภาระงาน,<round>,<sheet id>`. They tell a reader whose file it is, and let an import
 * refuse a file exported for another lecturer.
 */
const OWNER_KEYS = { lecturer: ['อาจารย์', 'lecturer'], department: ['สาขา', 'department'] } as const;

export function ownerRows(owner: FileOwner, extra: CsvCell[][] = []): CsvCell[][] {
  return [[`#${OWNER_KEYS[owner.kind ?? 'lecturer'][0]}`, owner.name, owner.id], ...extra];
}

const isMeta = (cells: string[]) => blank(cells[0]).startsWith('#');

function readOwner(meta: string[][]): FileOwner | null {
  for (const kind of ['lecturer', 'department'] as const) {
    const keys: readonly string[] = OWNER_KEYS[kind];
    const row = meta.find((cells) => keys.includes(blank(cells[0]).slice(1).trim().toLowerCase()));
    const id = blank(row?.[2]);
    if (row && id) return { id, name: blank(row[1]) || id, kind };
  }
  return null;
}

type Column<K extends string> = { key: K; label: string; required?: boolean };

const blank = (value: string | undefined) => (value ?? '').trim();

function readNumber(value: string): number | null | 'bad' {
  const cleaned = value.replace(/,/g, '').trim();
  if (cleaned === '') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 'bad';
}

/** A repeat of a row already saved (null) or of an earlier line in the same file */
const sameAs = (line: number | null | undefined, saved: string) => (line ? `ซ้ำกับแถวที่ ${line} ในไฟล์` : saved);

/** Header problems first, then each data row through `read` */
function plan<K extends string, T>(
  input: string,
  columns: readonly Column<K>[],
  owner: FileOwner,
  read: (cell: (key: K) => string, line: number) => ImportRow<T>,
): ImportPlan<T> {
  const all = parseCsv(input);
  const metaCount = all.findIndex((cells) => !isMeta(cells));
  const meta = metaCount < 0 ? all : all.slice(0, metaCount);
  const [header = [], ...data] = all.slice(meta.length);
  const fileOwner = readOwner(meta);
  // another lecturer's file, or a department file in a lecturer's import (or the other way round)
  const wrongOwner =
    fileOwner !== null &&
    ((fileOwner.kind ?? 'lecturer') !== (owner.kind ?? 'lecturer') ||
      fileOwner.id.toLowerCase() !== owner.id.toLowerCase());
  if (wrongOwner) return { rows: [], missing: [], fileOwner, wrongOwner };
  const index = columnIndex(header, columns);
  const missing = columns.filter((c) => c.required && index[c.key] === undefined).map((c) => c.label);
  if (missing.length > 0) return { rows: [], missing, fileOwner, wrongOwner };
  // line numbers as the spreadsheet shows them: metadata rows, then the header, then data
  const first = meta.length + 2;
  return {
    missing: [],
    fileOwner,
    wrongOwner,
    rows: data.map((cells, i) => read((key) => blank(index[key] === undefined ? '' : cells[index[key]]), first + i)),
  };
}

// --- teaching offerings ------------------------------------------------------------------

export const OFFERING_COLUMNS = [
  { key: 'academic_year', label: 'ปีการศึกษา', required: true },
  { key: 'term', label: 'ภาคเรียน', required: true },
  { key: 'course_code', label: 'รหัสวิชา', required: true },
  { key: 'section_no', label: 'ตอนเรียน' },
  { key: 'title', label: 'ชื่อวิชา' },
  { key: 'student_count', label: 'จำนวนนักศึกษา' },
  { key: 'credits', label: 'หน่วยกิตสอน' },
  { key: 'schedule', label: 'ตารางเวลา' },
] as const;

type OfferingKey = (typeof OFFERING_COLUMNS)[number]['key'];

export interface OfferingBody {
  academic_year: number;
  term: number;
  course_code: string;
  section_no: string | null;
  title: string | null;
  student_count: number | null;
  credits: number | null;
  schedule: ScheduleSlot[];
}

const offeringKey = (o: {
  academic_year: number;
  term: number | null;
  course_code: string;
  section_no: string | null;
}) => `${o.academic_year}|${o.term ?? ''}|${o.course_code.toUpperCase()}|${(o.section_no ?? '').toUpperCase()}`;

function readTerm(value: string): number | null {
  if (/^[123]$/.test(value)) return Number(value);
  if (/ฤดูร้อน|summer/i.test(value)) return 3;
  const match = value.match(/([12])$/);
  return match ? Number(match[1]) : null;
}

const WEEKDAY_NAMES: [number, string[]][] = Object.entries(WEEKDAYS).map(([day, names]) => [
  Number(day),
  [names.short, names.short.replace('.', ''), names.long, day],
]);
const ENGLISH_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function readWeekday(token: string): number | null {
  const lower = token.toLowerCase();
  const english = ENGLISH_DAYS.findIndex((day) => lower.startsWith(day));
  if (english >= 0) return english + 1;
  return WEEKDAY_NAMES.find(([, names]) => names.includes(token))?.[0] ?? null;
}

const pad = (time: string) => {
  const [h, m] = time.replace('.', ':').split(':');
  return `${h.padStart(2, '0')}:${m}`;
};

/** "จ. 09:30-12:30 SC3006; พ. 13:30-15:00" → slots, or the first piece it cannot read */
export function readSchedule(value: string): ScheduleSlot[] | string {
  if (value === '') return [];
  const slots: ScheduleSlot[] = [];
  for (const piece of value
    .split(/[;\n]/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const match = piece.match(/^(\S+)\s+(\d{1,2}[:.]\d{2})\s*[-–]\s*(\d{1,2}[:.]\d{2})(?:\s+(.+))?$/);
    const weekday = match ? readWeekday(match[1]) : null;
    if (!match || weekday === null) return piece;
    const start = pad(match[2]);
    const end = pad(match[3]);
    if (end <= start) return piece;
    slots.push({ weekday, start, end, room: match[4]?.trim() || null });
  }
  return slots;
}

export function writeSchedule(slots: ScheduleSlot[]): string {
  return slots
    .map((s) =>
      [WEEKDAYS[s.weekday]?.short ?? s.weekday, `${s.start.slice(0, 5)}-${s.end.slice(0, 5)}`, s.room]
        .filter(Boolean)
        .join(' '),
    )
    .join('; ');
}

/** One offering row: what it creates, or why not. `known` holds keys already there or earlier in the file */
function offeringRow(
  cell: (key: OfferingKey) => string,
  line: number,
  known: Map<string, number | null>,
  /** Keys of one lecturer among many (department import) */
  prefix = '',
): ImportRow<OfferingBody> {
  const errors: string[] = [];
  const year = readNumber(cell('academic_year'));
  if (year === null || year === 'bad' || !Number.isInteger(year) || year < 1) errors.push('ปีการศึกษาไม่ถูกต้อง');
  const term = readTerm(cell('term'));
  if (term === null) errors.push('ภาคเรียนต้องเป็น 1, 2 หรือ 3 (ฤดูร้อน)');
  const code = cell('course_code').toUpperCase();
  if (code === '') errors.push('ไม่มีรหัสวิชา');
  else if (code.length > 15) errors.push('รหัสวิชายาวเกิน 15 ตัว');
  const section = cell('section_no') || null;
  if (section && section.length > 10) errors.push('ตอนเรียนยาวเกิน 10 ตัว');
  const students = readNumber(cell('student_count'));
  if (students === 'bad' || (students !== null && (!Number.isInteger(students) || students < 0)))
    errors.push('จำนวนนักศึกษาต้องเป็นจำนวนเต็ม');
  const credits = readNumber(cell('credits'));
  if (credits === 'bad' || (credits !== null && credits < 0)) errors.push('หน่วยกิตต้องเป็นตัวเลข');
  const schedule = readSchedule(cell('schedule'));
  if (typeof schedule === 'string') errors.push(`อ่านตารางเวลาไม่ได้: "${schedule}"`);

  const title = cell('title') || null;
  const label = `${code || '–'}${section ? ` ตอน ${section}` : ''}`;
  // An older offering has no term, and its export leaves the term blank: that row is already there
  if (cell('term') === '' && typeof year === 'number' && code !== '') {
    const untermed = prefix + offeringKey({ academic_year: year, term: null, course_code: code, section_no: section });
    if (known.has(untermed)) {
      const note = sameAs(known.get(untermed), 'มีวิชานี้ ตอนนี้ อยู่แล้ว (ยังไม่ระบุภาคเรียน)');
      return { line, label, detail: title ?? '', state: 'exists', note, body: null };
    }
  }
  const detail = [title, term ? `${term === 3 ? 'ฤดูร้อน' : term}/${year === 'bad' ? '?' : (year ?? '?')}` : null]
    .filter(Boolean)
    .join(' · ');
  if (errors.length > 0) return { line, label, detail, state: 'error', note: errors.join(' · '), body: null };

  const body: OfferingBody = {
    academic_year: year as number,
    term: term as number,
    course_code: code,
    section_no: section,
    title,
    student_count: students as number | null,
    credits: credits as number | null,
    schedule: schedule as ScheduleSlot[],
  };
  const key = prefix + offeringKey(body);
  if (known.has(key))
    return {
      line,
      label,
      detail,
      state: 'exists',
      note: sameAs(known.get(key), 'มีวิชานี้ ตอนนี้ ในภาคนี้อยู่แล้ว'),
      body: null,
    };
  known.set(key, line);
  return { line, label, detail, state: 'ready', note: null, body };
}

export function planOfferings(input: string, existing: TeachingOffering[], owner: FileOwner): ImportPlan<OfferingBody> {
  const known = new Map<string, number | null>(existing.map((o) => [offeringKey(o), null]));
  return plan<OfferingKey, OfferingBody>(input, OFFERING_COLUMNS, owner, (cell, line) =>
    offeringRow(cell, line, known),
  );
}

export function offeringsCsv(offerings: TeachingOffering[], owner: FileOwner): string {
  return toCsv([
    ...ownerRows(owner),
    OFFERING_COLUMNS.map((c) => c.label),
    ...offerings.map((o) => [
      o.academic_year,
      o.term,
      o.course_code,
      o.section_no,
      o.title,
      o.student_count,
      o.credits,
      writeSchedule(o.schedule),
    ]),
  ]);
}

// --- a department's teaching offerings (staff import many lecturers at once) ------------------

/** The lecturer column first, then the same columns as one lecturer's file */
export const DEPARTMENT_OFFERING_COLUMNS = [
  { key: 'lecturer_email', label: 'อีเมลอาจารย์', required: true },
  { key: 'lecturer_name', label: 'ชื่ออาจารย์' },
  ...OFFERING_COLUMNS,
] as const;

type DepartmentOfferingKey = (typeof DEPARTMENT_OFFERING_COLUMNS)[number]['key'];

export type DepartmentOfferingBody = OfferingBody & { lecturer_id: string };

type Person = { lecturer_id: string; name_th: string; email: string };

/**
 * Rows for many lecturers of one department: each row names its lecturer by email (or by the Thai
 * name when the email is blank), who must be in the department. Each lecturer's existing courses
 * count as already there.
 */
export function planDepartmentOfferings(
  input: string,
  lecturers: Person[],
  existing: TeachingOffering[],
  department: FileOwner,
): ImportPlan<DepartmentOfferingBody> {
  const byEmail = new Map(lecturers.map((l) => [l.email.trim().toLowerCase(), l]));
  const byName = new Map(lecturers.map((l) => [l.name_th.trim(), l]));
  const known = new Map<string, number | null>(existing.map((o) => [`${o.lecturer_id}|${offeringKey(o)}`, null]));
  return plan<DepartmentOfferingKey, DepartmentOfferingBody>(
    input,
    DEPARTMENT_OFFERING_COLUMNS,
    { ...department, kind: 'department' },
    (cell, line) => {
      const email = cell('lecturer_email').toLowerCase();
      const person = (email && byEmail.get(email)) || byName.get(cell('lecturer_name'));
      const row = offeringRow(
        cell as (key: OfferingKey) => string,
        line,
        known,
        person ? `${person.lecturer_id}|` : '',
      );
      if (!person) {
        const who = cell('lecturer_email') || cell('lecturer_name') || 'ไม่ระบุ';
        const note = [`ไม่พบอาจารย์ ${who} ในสาขา`, row.state === 'error' ? row.note : null].filter(Boolean).join(' · ');
        return { ...row, label: `? · ${row.label}`, state: 'error', note, body: null };
      }
      return {
        ...row,
        label: `${person.name_th} · ${row.label}`,
        body: row.body ? { ...row.body, lecturer_id: person.lecturer_id } : null,
      };
    },
  );
}

/** Every lecturer's offerings of a department, in the department import's columns */
export function departmentOfferingsCsv(
  lecturers: Person[],
  offerings: TeachingOffering[],
  department: FileOwner,
): string {
  const personOf = new Map(lecturers.map((l) => [l.lecturer_id, l]));
  return toCsv([
    ...ownerRows({ ...department, kind: 'department' }),
    DEPARTMENT_OFFERING_COLUMNS.map((c) => c.label),
    ...offerings.map((o) => [
      personOf.get(o.lecturer_id)?.email,
      personOf.get(o.lecturer_id)?.name_th,
      o.academic_year,
      o.term,
      o.course_code,
      o.section_no,
      o.title,
      o.student_count,
      o.credits,
      writeSchedule(o.schedule),
    ]),
  ]);
}

// --- workload sheet lines -------------------------------------------------------------------

export const ENTRY_COLUMNS = [
  { key: 'item_id', label: 'รหัสข้อ', required: true },
  { key: 'section', label: 'ข้อ' },
  { key: 'item', label: 'รายการตามเกณฑ์' },
  { key: 'title', label: 'ชื่อเรื่อง' },
  { key: 'quantity', label: 'จำนวน', required: true },
  { key: 'participation_pct', label: 'สัดส่วนการมีส่วนร่วม (%)' },
  { key: 'course_code', label: 'รหัสวิชา' },
  { key: 'section_no', label: 'ตอนเรียน' },
  { key: 'student_count', label: 'จำนวนนักศึกษา' },
  { key: 'credits', label: 'หน่วยกิต' },
  { key: 'note', label: 'หมายเหตุ' },
  { key: 'details', label: 'ข้อมูลเพิ่มเติม' },
] as const;

type EntryKey = (typeof ENTRY_COLUMNS)[number]['key'];

export interface EntryBody {
  item_id: number;
  title: string | null;
  quantity: number;
  participation_pct: number;
  course_code: string | null;
  section_no: string | null;
  student_count: number | null;
  credits: number | null;
  note: string | null;
  details: Record<string, unknown> | null;
}

/** Every item of the rubric with the code of the clause it sits in */
export function rubricItems(form: RubricForm): { item: RubricItem; section: string }[] {
  const walk = (section: RubricFormSection): { item: RubricItem; section: string }[] => [
    ...section.items.map((item) => ({ item, section: section.code })),
    ...section.children.flatMap(walk),
  ];
  return form.categories.flatMap((category) => category.sections.flatMap(walk));
}

const entryKey = (e: {
  item_id: number;
  title: string | null;
  course_code: string | null;
  section_no: string | null;
  quantity: number;
}) =>
  [
    e.item_id,
    (e.title ?? '').trim().toLowerCase(),
    (e.course_code ?? '').toUpperCase(),
    e.section_no ?? '',
    e.quantity,
  ].join('|');

export function planEntries(
  input: string,
  form: RubricForm,
  existing: Entry[],
  owner: FileOwner,
): ImportPlan<EntryBody> {
  const items = new Map(rubricItems(form).map((row) => [row.item.id, row]));
  const known = new Map<string, number | null>(existing.map((e) => [entryKey(e), null]));
  return plan<EntryKey, EntryBody>(input, ENTRY_COLUMNS, owner, (cell, line) => {
    const itemId = readNumber(cell('item_id'));
    const found = typeof itemId === 'number' ? items.get(itemId) : undefined;
    const title = cell('title') || null;
    const label = found ? `${found.section} ${found.item.label_th}` : cell('item') || `รหัสข้อ ${cell('item_id') || '–'}`;
    const detail = title ?? '';
    const quantity = readNumber(cell('quantity'));
    // A template row nobody filled in: leave it, it is not a mistake
    if (quantity === null) return { line, label, detail, state: 'skip', note: 'ไม่ได้กรอกจำนวน', body: null };

    const errors: string[] = [];
    if (!found) errors.push('ไม่พบรหัสข้อนี้ในเกณฑ์ของใบนี้');
    else if (!found.item.is_active) errors.push('ข้อนี้เลิกใช้แล้ว');
    if (quantity === 'bad' || quantity <= 0) errors.push('จำนวนต้องมากกว่า 0');
    const participation = readNumber(cell('participation_pct'));
    if (participation === 'bad' || (participation !== null && (participation <= 0 || participation > 100)))
      errors.push('สัดส่วนต้องอยู่ระหว่าง 1–100');
    const students = readNumber(cell('student_count'));
    if (students === 'bad' || (students !== null && (!Number.isInteger(students) || students < 0)))
      errors.push('จำนวนนักศึกษาต้องเป็นจำนวนเต็ม');
    const credits = readNumber(cell('credits'));
    if (credits === 'bad' || (credits !== null && credits < 0)) errors.push('หน่วยกิตต้องเป็นตัวเลข');
    const read = readDetails(cell('details'), found?.item.field_schema ?? null);
    if (typeof read === 'string') errors.push(read);
    const details = typeof read === 'string' ? null : read;
    if (found) errors.push(...itemRuleErrors(found.item, cell, details, students, participation));
    if (errors.length > 0) return { line, label, detail, state: 'error', note: errors.join(' · '), body: null };

    const body: EntryBody = {
      item_id: itemId as number,
      title,
      quantity: quantity as number,
      participation_pct: (participation as number | null) ?? 100,
      course_code: cell('course_code').toUpperCase() || null,
      section_no: cell('section_no') || null,
      student_count: students as number | null,
      credits: credits as number | null,
      note: cell('note') || null,
      details,
    };
    const key = entryKey(body);
    if (known.has(key))
      return { line, label, detail, state: 'exists', note: sameAs(known.get(key), 'มีรายการนี้ในใบอยู่แล้ว'), body: null };
    known.set(key, line);
    return { line, label, detail, state: 'ready', note: null, body };
  });
}

/** Fields the item may ask for that are columns of the line itself, not extra fields (backend ENTRY_COLUMNS) */
const LINE_COLUMNS = ['title', 'course_code', 'section_no', 'student_count', 'credits'];

/**
 * The item's own rules, as the backend checks them (scoring.validate_entry), so the preview says
 * what the backend would refuse: the student tier, a fixed 100% share, and the extra fields.
 */
function itemRuleErrors(
  item: RubricItem,
  cell: (key: EntryKey) => string,
  details: Record<string, unknown> | null,
  students: number | null | 'bad',
  participation: number | null | 'bad',
): string[] {
  const errors: string[] = [];
  if (item.tier_min != null || item.tier_max != null) {
    const range = `${item.tier_min ?? 0}–${item.tier_max ?? '∞'}`;
    if (students === null) errors.push(`ข้อนี้ต้องใส่จำนวนนักศึกษา (${range} คน)`);
    else if (
      typeof students === 'number' &&
      ((item.tier_min != null && students < item.tier_min) || (item.tier_max != null && students > item.tier_max))
    )
      errors.push(`จำนวนนักศึกษา ${students} ไม่อยู่ในช่วงของข้อนี้ (${range} คน)`);
  }
  if (!item.uses_participation && typeof participation === 'number' && participation !== 100)
    errors.push('ข้อนี้คิดเต็ม 100% เสมอ เว้นสัดส่วนไว้');
  const schema = item.field_schema ?? {};
  for (const key of Object.keys(details ?? {})) {
    if (!(key in schema) || LINE_COLUMNS.includes(key)) errors.push(`ข้อนี้ไม่มีช่อง ${key}`);
  }
  const missing: string[] = [];
  for (const [key, spec] of Object.entries(schema)) {
    const value = LINE_COLUMNS.includes(key) ? cell(key as EntryKey) || null : details?.[key];
    if (value === undefined || value === null || value === '') {
      if (spec.required) missing.push(key);
    } else if (spec.type === 'enum' && spec.values && !spec.values.includes(String(value))) {
      errors.push(`${key} ต้องเป็นหนึ่งใน ${spec.values.join(', ')}`);
    }
  }
  if (missing.length > 0) errors.push(`ข้อนี้ต้องกรอก ${missing.map((key) => `${key}=…`).join('; ')}`);
  return errors;
}

/**
 * The extra fields of a line, as people type them in a spreadsheet: "hours=45; topic=AI".
 * A JSON object is read too. Values become numbers where the item's field asks for a number.
 */
export function readDetails(
  value: string,
  schema: Record<string, FieldSpec> | null,
): Record<string, unknown> | null | string {
  if (value === '') return null;
  let raw: Record<string, unknown>;
  if (value.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'ข้อมูลเพิ่มเติมอ่านไม่ได้';
      raw = parsed as Record<string, unknown>;
    } catch {
      return 'ข้อมูลเพิ่มเติมอ่านไม่ได้ (JSON ไม่ครบ)';
    }
  } else {
    raw = {};
    for (const pair of value
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)) {
      const at = pair.indexOf('=');
      if (at <= 0) return `ข้อมูลเพิ่มเติมต้องเป็น ชื่อ=ค่า: "${pair}"`;
      raw[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
    }
  }
  const details: Record<string, unknown> = {};
  for (const [key, given] of Object.entries(raw)) {
    if (given === '' || given === null) continue;
    const type = schema?.[key]?.type;
    if ((type === 'int' || type === 'number' || type === 'money') && typeof given === 'string') {
      const parsed = readNumber(given);
      if (typeof parsed !== 'number') return `${key} ต้องเป็นตัวเลข`;
      details[key] = parsed;
    } else if (type === 'bool' && typeof given === 'string') {
      details[key] = /^(1|true|yes|ใช่|y)$/i.test(given);
    } else {
      details[key] = given;
    }
  }
  return Object.keys(details).length > 0 ? details : null;
}

/** "hours=45; topic=AI", or JSON when a value would break that form */
export function writeDetails(details: Record<string, unknown> | null): string | null {
  const entries = Object.entries(details ?? {});
  if (entries.length === 0) return null;
  const plain = entries.every(([, v]) => !/[;=]/.test(String(v)) && (v === null || typeof v !== 'object'));
  return plain ? entries.map(([k, v]) => `${k}=${v ?? ''}`).join('; ') : JSON.stringify(details);
}

function entryRow(item: RubricItem | undefined, section: string, entry: Partial<Entry>): CsvCell[] {
  return [
    entry.item_id ?? item?.id,
    section,
    item?.label_th,
    entry.title,
    entry.quantity,
    entry.participation_pct,
    entry.course_code,
    entry.section_no,
    entry.student_count,
    entry.credits,
    entry.note,
    writeDetails(entry.details ?? null),
  ];
}

/** The sheet a file was exported from, as a metadata row under the lecturer's */
export interface FileSheet {
  id: string;
  round: string;
}

const sheetRows = (sheet?: FileSheet): CsvCell[][] => (sheet ? [['#ใบภาระงาน', sheet.round, sheet.id]] : []);

export function entriesCsv(form: RubricForm, entries: Entry[], owner: FileOwner, sheet?: FileSheet): string {
  const items = new Map(rubricItems(form).map((row) => [row.item.id, row]));
  return toCsv([
    ...ownerRows(owner, sheetRows(sheet)),
    ENTRY_COLUMNS.map((c) => c.label),
    ...entries.map((entry) => {
      const found = items.get(entry.item_id);
      return entryRow(found?.item, found?.section ?? '', entry);
    }),
  ]);
}

/** Every item in use, one row each with the quantity left blank: fill in, then import */
export function entriesTemplateCsv(form: RubricForm, owner: FileOwner, sheet?: FileSheet): string {
  return toCsv([
    ...ownerRows(owner, sheetRows(sheet)),
    ENTRY_COLUMNS.map((c) => c.label),
    ...rubricItems(form)
      .filter((row) => row.item.is_active)
      // the extra fields the item asks for, named and left blank to fill in
      .map((row) => {
        const required = Object.entries(row.item.field_schema ?? {}).filter(
          ([key, spec]) => spec.required && !LINE_COLUMNS.includes(key),
        );
        const cells = entryRow(row.item, row.section, {});
        cells[cells.length - 1] = required.map(([key]) => `${key}=`).join('; ') || null;
        return cells;
      }),
  ]);
}

// --- many lecturers' sheets in one file (staff export) -----------------------------------------

export interface SheetForCsv {
  lecturer: { name_th: string; email: string };
  status: string;
  form: RubricForm;
  entries: Entry[];
}

/**
 * Several sheets of a round in one file, for staff to work on: who, the sheet's status, then the
 * same line columns as one sheet's export. A sheet with no lines still gets a row, so everyone shows.
 */
export function sheetsCsv(sheets: SheetForCsv[], meta: CsvCell[][]): string {
  const width = ENTRY_COLUMNS.length;
  return toCsv([
    ...meta,
    ['อีเมลอาจารย์', 'ชื่ออาจารย์', 'สถานะใบ', ...ENTRY_COLUMNS.map((c) => c.label)],
    ...sheets.flatMap((sheet) => {
      const who = [sheet.lecturer.email, sheet.lecturer.name_th, sheet.status];
      if (sheet.entries.length === 0) return [[...who, ...Array<CsvCell>(width).fill(null)]];
      const items = new Map(rubricItems(sheet.form).map((row) => [row.item.id, row]));
      return sheet.entries.map((entry) => {
        const found = items.get(entry.item_id);
        return [...who, ...entryRow(found?.item, found?.section ?? '', entry)];
      });
    }),
  ]);
}
