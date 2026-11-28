'use client';

import { Check, Info } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { Field, inputClass, linkClass } from '@/components/manage/ui';
import { POSITION_LABEL, UNIT_LABEL, formatNumber, offeringLabel } from '@/lib/backend/labels';
import type {
  Entry,
  FieldSpec,
  RubricForm,
  RubricFormCategory,
  RubricFormSection,
  RubricItem,
  TeachingOffering,
} from '@/types/backend';

/** Columns of submission_entry that a field_schema may name (checked on the column) */
const ENTRY_COLUMNS = new Set(['title', 'course_code', 'section_no', 'student_count', 'credits']);

/** Thai labels for the extra field_schema keys the rubric uses; an unknown key shows as is */
const DETAIL_LABEL: Record<string, string> = {
  hours: 'จำนวนชั่วโมง',
  quartile: 'ควอไทล์ของวารสาร',
};

/** One kind of work the user can pick: a rubric section with its items */
interface SectionOption {
  section: RubricFormSection;
  items: RubricItem[];
  /** Every item is a student-count tier: the item follows from the count, there is nothing to pick */
  tiered: boolean;
}

function sectionsOf(category: RubricFormCategory): RubricFormSection[] {
  const walk = (sections: RubricFormSection[]): RubricFormSection[] =>
    sections.flatMap((section) => [section, ...walk(section.children)]);
  return walk(category.sections);
}

const isTier = (item: RubricItem) => item.tier_min !== null || item.tier_max !== null;
const inTier = (item: RubricItem, count: number) =>
  (item.tier_min === null || count >= item.tier_min) && (item.tier_max === null || count <= item.tier_max);

/** The sections of a category that have something to pick; `keepItemId` (the edited line's item) stays even when turned off */
function optionsOf(category: RubricFormCategory | undefined, keepItemId?: number): SectionOption[] {
  if (!category) return [];
  return sectionsOf(category)
    .map((section) => {
      const items = section.items
        .filter((item) => item.is_active || item.id === keepItemId)
        .sort((a, b) => (a.tier_min ?? 0) - (b.tier_min ?? 0));
      return { section, items, tiered: items.length > 0 && items.every(isTier) };
    })
    .filter((option) => option.items.length > 0);
}

/** The category and section that hold an item */
function placeOf(form: RubricForm, itemId: number) {
  for (const category of form.categories) {
    const section = sectionsOf(category).find((s) => s.items.some((item) => item.id === itemId));
    if (section) return { categoryId: category.id, sectionId: section.id };
  }
  return undefined;
}

function sectionHint(option: SectionOption): string {
  if (option.tiered) return 'กรอกจำนวนนักศึกษา ระบบเลือกช่วงให้';
  if (option.items.length > 1) return option.items.map((item) => item.label_th).join(' / ');
  return option.items[0].label_th;
}

function toDetailValue(spec: FieldSpec, raw: string | boolean): unknown {
  if (spec.type === 'bool') return raw === true;
  if (raw === '') return undefined;
  if (spec.type === 'int') return Number.parseInt(String(raw), 10);
  if (spec.type === 'number' || spec.type === 'money') return Number(raw);
  return raw;
}

/** A card-like radio: the native input stays (keyboard, required, form reset) but is visually hidden */
const cardClass =
  'group relative flex cursor-pointer gap-3 rounded-xl border border-line bg-surface p-3 transition-[border-color,background-color] duration-150 hover:border-ink/25 has-checked:border-brand has-checked:bg-brand-soft/50 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand';

function CodeMark({ code }: { code: string }) {
  return (
    <span
      aria-hidden
      className="grid h-7 min-w-7 shrink-0 place-items-center rounded-md bg-line-soft px-1.5 text-xs font-semibold text-ink-muted tabular-nums transition-colors duration-150 group-has-checked:bg-brand group-has-checked:text-white"
    >
      {code}
    </span>
  );
}

/**
 * Inputs of one entry, in steps: the kind of work (a rubric section) first, then what that kind
 * needs. A section of student-count tiers has no item to pick: the student count decides it. A
 * section with several items (roles) offers them as a choice. The chosen item goes out as one
 * hidden `item_id`, and the extra `field_schema` fields as one hidden `details_json`.
 * The score is never entered: the backend computes it.
 */
export function EntryFields({
  form,
  entry,
  categoryId,
  publications = [],
  offerings = [],
  offeringYear,
}: {
  form: RubricForm;
  entry?: Entry;
  /** Offer only this category (the "+" of a category row); otherwise the edited line's category, or a choice */
  categoryId?: number;
  /** The owner's own publications, to link a line to one */
  publications?: { publication_id: number; title: string; publication_year: number | null }[];
  /** The owner's confirmed teaching offerings this line may claim (not claimed by another line) */
  offerings?: TeachingOffering[];
  /** Academic year of the sheet's round, for the hint */
  offeringYear?: number;
}) {
  const entryPlace = entry ? placeOf(form, entry.item_id) : undefined;

  const pickCategory = categoryId === undefined && !entryPlace;
  const [chosenCategoryId, setChosenCategoryId] = useState<number | undefined>(
    categoryId ?? entryPlace?.categoryId ?? (form.categories.length === 1 ? form.categories[0].id : undefined)
  );
  const category = form.categories.find((c) => c.id === chosenCategoryId);
  const options = optionsOf(category, entry?.item_id);

  const [sectionId, setSectionId] = useState<number | undefined>(entryPlace?.sectionId);
  const [roleId, setRoleId] = useState<number | undefined>(entry?.item_id);
  const [offeringId, setOfferingId] = useState(entry?.teaching_offering_id ?? '');
  // Picking an offering fills these in; they stay editable
  const [fields, setFields] = useState({
    title: entry?.title ?? '',
    course_code: entry?.course_code ?? '',
    section_no: entry?.section_no ?? '',
    student_count: entry?.student_count === null || entry?.student_count === undefined ? '' : String(entry.student_count),
    credits: entry?.credits === null || entry?.credits === undefined ? '' : String(entry.credits),
  });
  const [details, setDetails] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(
      Object.entries(entry?.details ?? {}).map(([key, value]) => [
        key,
        typeof value === 'boolean' ? value : String(value ?? ''),
      ])
    )
  );

  // A category with a single kind of work has nothing to pick
  const option = options.find((o) => o.section.id === sectionId) ?? (options.length === 1 ? options[0] : undefined);
  const studentCount = fields.student_count === '' ? undefined : Number.parseInt(fields.student_count, 10);
  const countGiven = studentCount !== undefined && Number.isFinite(studentCount) && studentCount >= 0;

  let item: RubricItem | undefined;
  if (option?.tiered) item = countGiven ? option.items.find((candidate) => inTier(candidate, studentCount)) : undefined;
  else if (option?.items.length === 1) item = option.items[0];
  else item = option?.items.find((candidate) => candidate.id === roleId);

  // Which inputs show: the matched item, or before the count or role is given, the section's first item
  const shape = item ?? option?.items[0];
  const schema = Object.entries(shape?.field_schema ?? {}).filter(([name]) => !ENTRY_COLUMNS.has(name));
  const schemaNames = new Set(Object.keys(shape?.field_schema ?? {}));
  const needsStudents = !!option?.tiered || (!!shape && isTier(shape)) || schemaNames.has('student_count');
  const teaches = !!shape && (shape.counts_teaching_credit || schemaNames.has('course_code'));
  // Course code and section only mean something for teaching; an edited line keeps what it has
  const showCourse = teaches || fields.course_code !== '' || fields.section_no !== '';
  const noTier = !!option?.tiered && countGiven && !item;
  const tierRange = option?.tiered
    ? {
        min: Math.min(...option.items.map((i) => i.tier_min ?? 0)),
        max: option.items.some((i) => i.tier_max === null) ? null : Math.max(...option.items.map((i) => i.tier_max ?? 0)),
      }
    : undefined;

  // A count that fits no tier blocks the submit in the browser, with the reason on the field
  const countRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    countRef.current?.setCustomValidity(noTier ? 'จำนวนนักศึกษานี้ไม่อยู่ในช่วงใดของเกณฑ์' : '');
  }, [noTier]);

  const detailsJson = JSON.stringify(
    Object.fromEntries(
      schema
        .map(([name, spec]) => [name, toDetailValue(spec, details[name] ?? (spec.type === 'bool' ? false : ''))])
        .filter(([, value]) => value !== undefined)
    )
  );

  if (options.length === 0 && !pickCategory && !entry) {
    return <p className="text-sm text-ink-muted">เกณฑ์ของรอบนี้ยังไม่มีตัวเลือกที่เปิดใช้ในหมวดนี้</p>;
  }

  return (
    <div className="space-y-5">
      {pickCategory ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">หมวด *</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {form.categories.map((c) => (
              <label key={c.id} className={`${cardClass} items-center`}>
                <input
                  type="radio"
                  name="entry_category"
                  value={c.id}
                  required
                  checked={chosenCategoryId === c.id}
                  onChange={() => {
                    setChosenCategoryId(c.id);
                    setSectionId(undefined);
                    setRoleId(undefined);
                  }}
                  className="sr-only"
                />
                <CodeMark code={c.code} />
                <span className="text-sm font-medium text-ink">{c.name_th}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {options.length > 1 ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">ประเภทงาน *</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.map((o) => (
              <label key={o.section.id} className={cardClass}>
                <input
                  type="radio"
                  name="entry_section"
                  value={o.section.id}
                  required
                  checked={option?.section.id === o.section.id}
                  onChange={() => {
                    setSectionId(o.section.id);
                    setRoleId(o.items.length === 1 ? o.items[0].id : undefined);
                  }}
                  className="sr-only"
                />
                <CodeMark code={o.section.code} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{o.section.name_th}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{sectionHint(o)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : option ? (
        <p className="flex items-center gap-2 text-sm text-ink">
          <CodeMark code={option.section.code} />
          {option.section.name_th}
        </p>
      ) : null}

      {option ? (
        <div key={option.section.id} className="entry-step space-y-4">
          {!option.tiered && option.items.length > 1 ? (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink">บทบาทในงานนี้ *</legend>
              <div className="flex flex-wrap gap-2">
                {option.items.map((candidate) => (
                  <label
                    key={candidate.id}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-ink transition-[border-color,background-color,color] duration-150 hover:border-ink/25 has-checked:border-brand has-checked:bg-brand-soft/50 has-checked:font-semibold has-checked:text-brand has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
                  >
                    <input
                      type="radio"
                      name="entry_role"
                      value={candidate.id}
                      required
                      checked={roleId === candidate.id}
                      onChange={() => setRoleId(candidate.id)}
                      className="peer sr-only"
                    />
                    <Check aria-hidden size={15} strokeWidth={2.25} className="hidden peer-checked:block" />
                    {candidate.label_th}
                    {candidate.is_active ? '' : ' (ปิดใช้แล้ว)'}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {teaches ? (
            <Field
              label="เลือกจากการเปิดสอนของฉัน (ถ้ามี)"
              hint={`เลือกแล้วรหัสวิชา ตอนเรียน และจำนวนนักศึกษาถูกกรอกให้ แก้เองต่อได้ แสดงเฉพาะที่ยืนยันแล้วและยังไม่ถูกใช้ ปีการศึกษา ${offeringYear ?? ''}`}
            >
              {entry?.teaching_offering_id ? <input type="hidden" name="teaching_offering_was" value="1" /> : null}
              <select
                name="teaching_offering_id"
                value={offeringId}
                onChange={(event) => {
                  const picked = offerings.find((offering) => offering.id === event.target.value);
                  setOfferingId(event.target.value);
                  if (picked) {
                    setFields({
                      title: picked.title ?? fields.title,
                      course_code: picked.course_code,
                      section_no: picked.section_no ?? '',
                      student_count: picked.student_count === null ? '' : String(picked.student_count),
                      credits: picked.credits === null ? '' : String(picked.credits),
                    });
                  }
                }}
                className={inputClass}
              >
                <option value="">ไม่เลือก (กรอกเอง)</option>
                {offerings.map((offering) => (
                  <option key={offering.id} value={offering.id}>
                    {offeringLabel(offering)}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-ink-muted">
                เพิ่มหรือยืนยันการเปิดสอนได้ที่{' '}
                <Link href="/manage/teaching-offerings" className={linkClass}>
                  การเปิดสอนของฉัน
                </Link>
              </span>
            </Field>
          ) : null}

          {needsStudents ? (
            <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-start">
              <Field label="จำนวนนักศึกษา *">
                <input
                  ref={countRef}
                  name="student_count"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  required
                  aria-invalid={noTier || undefined}
                  aria-describedby={option.tiered ? `tier-${option.section.id}` : undefined}
                  value={fields.student_count}
                  onChange={(event) => setFields({ ...fields, student_count: event.target.value })}
                  className={`${inputClass} tabular-nums ${noTier ? 'border-brand' : ''}`}
                />
              </Field>
              {option.tiered ? (
                <div id={`tier-${option.section.id}`} aria-live="polite" className="text-sm">
                  <span className="mb-1 block font-medium text-ink">ช่วงที่ใช้คิดคะแนน</span>
                  <ul className="flex flex-wrap gap-1.5">
                    {option.items.map((tier) => {
                      const on = item?.id === tier.id;
                      return (
                        <li
                          key={tier.id}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-[border-color,background-color,color] duration-150 ${
                            on
                              ? 'border-brand bg-brand-soft/60 font-semibold text-brand'
                              : 'border-dashed border-line text-ink-muted'
                          }`}
                        >
                          {on ? <Check aria-hidden size={14} strokeWidth={2.25} /> : null}
                          {tier.label_th}
                          {on ? <span className="sr-only">(ช่วงที่ตรงกับจำนวนนักศึกษา)</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                  <p className={`mt-1.5 text-xs ${noTier ? 'text-brand' : 'text-ink-muted'}`}>
                    {noTier && tierRange
                      ? `ไม่มีช่วงสำหรับ ${formatNumber(studentCount)} คน เกณฑ์รอบนี้รับ ${tierRange.min}–${tierRange.max ?? 'ขึ้นไป'} คน`
                      : item
                        ? 'ระบบเลือกช่วงจากจำนวนนักศึกษาให้แล้ว'
                        : 'กรอกจำนวนนักศึกษา แล้วระบบจะเลือกช่วงให้'}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="ชื่อเรื่อง / โครงการ / นักศึกษา" className="sm:col-span-2">
              <input
                name="title"
                maxLength={500}
                value={fields.title}
                onChange={(event) => setFields({ ...fields, title: event.target.value })}
                className={inputClass}
              />
            </Field>
            {showCourse ? (
              <>
                <Field label="รหัสวิชา">
                  <input
                    name="course_code"
                    maxLength={15}
                    placeholder="CS222"
                    value={fields.course_code}
                    onChange={(event) => setFields({ ...fields, course_code: event.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="ตอนเรียน (section)">
                  <input
                    name="section_no"
                    maxLength={10}
                    value={fields.section_no}
                    onChange={(event) => setFields({ ...fields, section_no: event.target.value })}
                    className={inputClass}
                  />
                </Field>
              </>
            ) : null}
            <Field label={`จำนวน (${shape ? UNIT_LABEL[shape.unit] : 'หน่วย'}) *`}>
              <input
                name="quantity"
                type="number"
                step="0.01"
                min={0.01}
                required
                defaultValue={entry?.quantity ?? 1}
                className={`${inputClass} tabular-nums`}
              />
            </Field>
            {shape?.uses_participation ? (
              <Field label="สัดส่วนการมีส่วนร่วม (%) *">
                <input
                  name="participation_pct"
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={100}
                  required
                  defaultValue={entry?.participation_pct ?? 100}
                  className={`${inputClass} tabular-nums`}
                />
              </Field>
            ) : (
              <input type="hidden" name="participation_pct" value="100" />
            )}
            {shape?.counts_teaching_credit || schemaNames.has('credits') ? (
              <Field label="หน่วยกิตสอน">
                <input
                  name="credits"
                  type="number"
                  step="0.01"
                  min={0}
                  value={fields.credits}
                  onChange={(event) => setFields({ ...fields, credits: event.target.value })}
                  className={`${inputClass} tabular-nums`}
                />
              </Field>
            ) : null}
            {schema.map(([name, spec]) => (
              <Field key={name} label={`${DETAIL_LABEL[name] ?? name}${spec.required ? ' *' : ''}`}>
                {spec.type === 'enum' ? (
                  <select
                    value={String(details[name] ?? '')}
                    onChange={(event) => setDetails({ ...details, [name]: event.target.value })}
                    required={spec.required}
                    className={inputClass}
                  >
                    <option value="">—</option>
                    {spec.values?.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                ) : spec.type === 'bool' ? (
                  <input
                    type="checkbox"
                    checked={details[name] === true}
                    onChange={(event) => setDetails({ ...details, [name]: event.target.checked })}
                    className="h-4 w-4 accent-brand"
                  />
                ) : (
                  <input
                    type={spec.type === 'date' ? 'date' : spec.type === 'string' ? 'text' : 'number'}
                    step={spec.type === 'int' ? 1 : 'any'}
                    value={String(details[name] ?? '')}
                    onChange={(event) => setDetails({ ...details, [name]: event.target.value })}
                    required={spec.required}
                    className={inputClass}
                  />
                )}
              </Field>
            ))}
          </div>

          {item ? (
            <p className="flex gap-2 text-xs text-ink-muted">
              <Info aria-hidden size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />
              <span>
                {item.weight_mode === 'fixed'
                  ? `คิดคะแนน: น้ำหนัก ${formatNumber(item.weight)} × คะแนนฐาน ${formatNumber(form.base_points)} ต่อ ${formatNumber(item.unit_divisor)} ${UNIT_LABEL[item.unit]}`
                  : `${item.assessor_position ? POSITION_LABEL[item.assessor_position] : 'ผู้บริหาร'} เป็นผู้ให้ค่า ${formatNumber(item.weight_min)}–${formatNumber(item.weight_max)} หลังส่งใบ (ระหว่างนี้คะแนนเป็น 0)`}
                {item.once_per_round ? ' · ใช้ได้ครั้งเดียวต่อรอบ' : ''}
              </span>
            </p>
          ) : null}

          <Field
            label="ผูกกับผลงานตีพิมพ์ของฉัน (ถ้ามี)"
            hint="ใช้กับรายการงานวิชาการ เลือกได้เฉพาะผลงานที่คุณเป็นผู้แต่ง เพิ่มผลงานใหม่ได้ที่หน้านี้ด้านบน"
          >
            {entry?.publication_id ? <input type="hidden" name="publication_was" value="1" /> : null}
            <select name="publication_id" defaultValue={entry?.publication_id ?? ''} className={inputClass}>
              <option value="">ไม่ผูกกับผลงาน</option>
              {publications.map((publication) => (
                <option key={publication.publication_id} value={publication.publication_id}>
                  {publication.publication_year ? `${publication.publication_year} · ` : ''}
                  {publication.title}
                </option>
              ))}
            </select>
          </Field>

          <Field label="หมายเหตุ">
            <textarea name="note" rows={2} maxLength={5000} defaultValue={entry?.note ?? ''} className={inputClass} />
          </Field>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">
          {pickCategory && !category ? 'เลือกหมวดก่อน' : 'เลือกประเภทงานก่อน'} แล้วช่องที่ต้องกรอกจะขึ้นมา
        </p>
      )}

      <input type="hidden" name="item_id" value={item?.id ?? ''} />
      <input type="hidden" name="details_json" value={schema.length ? detailsJson : ''} />
    </div>
  );
}
