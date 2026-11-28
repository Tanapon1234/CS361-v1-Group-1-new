'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Field, inputClass, linkClass } from '@/components/manage/ui';
import { POSITION_LABEL, UNIT_LABEL, formatNumber, offeringLabel } from '@/lib/backend/labels';
import type {
  Entry,
  FieldSpec,
  RubricForm,
  RubricFormSection,
  RubricItem,
  TeachingOffering,
} from '@/types/backend';

/** Columns of submission_entry that a field_schema may name (checked on the column) */
const ENTRY_COLUMNS = new Set(['title', 'course_code', 'section_no', 'student_count', 'credits']);

interface Choice {
  item: RubricItem;
  group: string;
}

function choicesOf(form: RubricForm, categoryId?: number): Choice[] {
  const walk = (sections: RubricFormSection[], category: string): Choice[] =>
    sections.flatMap((section) => [
      ...section.items
        .filter((item) => item.is_active)
        .map((item) => ({ item, group: `${category} › ${section.code} ${section.name_th}` })),
      ...walk(section.children, category),
    ]);
  return form.categories
    .filter((category) => categoryId === undefined || category.id === categoryId)
    .flatMap((category) => walk(category.sections, `หมวด ${category.code}`));
}

function toDetailValue(spec: FieldSpec, raw: string | boolean): unknown {
  if (spec.type === 'bool') return raw === true;
  if (raw === '') return undefined;
  if (spec.type === 'int') return Number.parseInt(String(raw), 10);
  if (spec.type === 'number' || spec.type === 'money') return Number(raw);
  return raw;
}

/**
 * Inputs of one entry. Which inputs show depends on the chosen rubric item; the extra
 * `field_schema` fields are sent as one JSON `details_json` hidden input.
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
  /** Offer only the items of this category (the "+" of a category section) */
  categoryId?: number;
  /** The owner's own publications, to link a line to one */
  publications?: { publication_id: number; title: string; publication_year: number | null }[];
  /** The owner's confirmed teaching offerings this line may claim (not claimed by another line) */
  offerings?: TeachingOffering[];
  /** Academic year of the sheet's round, for the hint */
  offeringYear?: number;
}) {
  const choices = useMemo(() => choicesOf(form, categoryId), [form, categoryId]);
  const [itemId, setItemId] = useState<number>(entry?.item_id ?? choices[0]?.item.id ?? 0);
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

  const item =
    choices.find((choice) => choice.item.id === itemId)?.item ??
    // an entry whose item was turned off later still has to be editable
    form.categories
      .flatMap((c) => c.sections)
      .flatMap(function all(s: RubricFormSection): RubricItem[] {
        return [...s.items, ...s.children.flatMap(all)];
      })
      .find((candidate) => candidate.id === itemId);

  const schema = Object.entries(item?.field_schema ?? {}).filter(([name]) => !ENTRY_COLUMNS.has(name));
  const schemaNames = new Set(Object.keys(item?.field_schema ?? {}));
  const needsStudents = item?.tier_min !== null || item?.tier_max !== null || schemaNames.has('student_count');
  const teaches = !!item && (item.counts_teaching_credit || schemaNames.has('course_code'));
  const groups = [...new Set(choices.map((choice) => choice.group))];

  const detailsJson = JSON.stringify(
    Object.fromEntries(
      schema
        .map(([name, spec]) => [name, toDetailValue(spec, details[name] ?? (spec.type === 'bool' ? false : ''))])
        .filter(([, value]) => value !== undefined)
    )
  );

  if (choices.length === 0 && !entry) {
    return <p className="text-sm text-ink-muted">เกณฑ์ของรอบนี้ยังไม่มีตัวเลือกที่เปิดใช้</p>;
  }

  return (
    <div className="space-y-4">
      <Field label="รายการภาระงาน *">
        <select
          name="item_id"
          value={itemId}
          onChange={(event) => setItemId(Number(event.target.value))}
          className={inputClass}
          required
        >
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {choices
                .filter((choice) => choice.group === group)
                .map(({ item: option }) => (
                  <option key={option.id} value={option.id}>
                    {option.label_th}
                  </option>
                ))}
            </optgroup>
          ))}
          {entry && !choices.some((choice) => choice.item.id === entry.item_id) && item ? (
            <option value={item.id}>{item.label_th} (ปิดใช้แล้ว)</option>
          ) : null}
        </select>
      </Field>

      {item ? (
        <p className="rounded-lg bg-surface-alt px-3 py-2 text-xs text-ink-muted">
          {item.weight_mode === 'fixed'
            ? `น้ำหนัก ${formatNumber(item.weight)} × คะแนนฐาน ${formatNumber(form.base_points)} ต่อ ${formatNumber(item.unit_divisor)} ${UNIT_LABEL[item.unit]}`
            : `${item.assessor_position ? POSITION_LABEL[item.assessor_position] : 'ผู้บริหาร'} เป็นผู้ให้ค่า ${formatNumber(item.weight_min)}–${formatNumber(item.weight_max)} หลังส่งใบ (ระหว่างนี้คะแนนเป็น 0)`}
          {item.tier_min !== null || item.tier_max !== null
            ? ` · ใช้กับจำนวนนักศึกษา ${item.tier_min ?? 0}–${item.tier_max ?? 'ขึ้นไป'} คน`
            : ''}
          {item.once_per_round ? ' · ใช้ได้ครั้งเดียวต่อรอบ' : ''}
        </p>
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
        <Field label={`จำนวน (${item ? UNIT_LABEL[item.unit] : 'หน่วย'}) *`}>
          <input name="quantity" type="number" step="0.01" min={0.01} required defaultValue={entry?.quantity ?? 1} className={inputClass} />
        </Field>
        {needsStudents ? (
          <Field label="จำนวนนักศึกษา *">
            <input
              name="student_count"
              type="number"
              min={0}
              required
              value={fields.student_count}
              onChange={(event) => setFields({ ...fields, student_count: event.target.value })}
              className={inputClass}
            />
          </Field>
        ) : null}
        {item?.uses_participation ? (
          <Field label="สัดส่วนการมีส่วนร่วม (%) *">
            <input name="participation_pct" type="number" step="0.01" min={0.01} max={100} required defaultValue={entry?.participation_pct ?? 100} className={inputClass} />
          </Field>
        ) : (
          <input type="hidden" name="participation_pct" value="100" />
        )}
        {item?.counts_teaching_credit || schemaNames.has('credits') ? (
          <Field label="หน่วยกิตสอน">
            <input
              name="credits"
              type="number"
              step="0.01"
              min={0}
              value={fields.credits}
              onChange={(event) => setFields({ ...fields, credits: event.target.value })}
              className={inputClass}
            />
          </Field>
        ) : null}
        {schema.map(([name, spec]) => (
          <Field key={name} label={`${name}${spec.required ? ' *' : ''}`}>
            {spec.type === 'enum' ? (
              <select
                value={String(details[name] ?? '')}
                onChange={(event) => setDetails({ ...details, [name]: event.target.value })}
                required={spec.required}
                className={inputClass}
              >
                <option value="">—</option>
                {spec.values?.map((value) => (
                  <option key={value} value={value}>{value}</option>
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
      <input type="hidden" name="details_json" value={schema.length ? detailsJson : ''} />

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
  );
}
