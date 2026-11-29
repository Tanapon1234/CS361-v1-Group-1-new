import { ScheduleFields } from '@/components/manage/schedule-fields';
import { Field, inputClass } from '@/components/manage/ui';
import { TERM_LABEL } from '@/lib/backend/labels';
import type { TeachingOffering } from '@/types/backend';

/** Inputs of one teaching offering (create and edit) */
export function OfferingFields({
  offering,
  defaultYear,
  defaultTerm,
}: {
  offering?: TeachingOffering;
  defaultYear?: number;
  defaultTerm?: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Field label="ปีการศึกษา *">
        <input
          name="academic_year"
          type="number"
          min={1}
          required
          defaultValue={offering?.academic_year ?? defaultYear ?? ''}
          className={inputClass}
        />
      </Field>
      <Field label={offering && offering.term === null ? 'ภาคเรียน (ยังไม่ระบุ)' : 'ภาคเรียน *'}>
        <select
          name="term"
          required={!offering || offering.term !== null}
          defaultValue={offering?.term ?? defaultTerm ?? ''}
          className={inputClass}
        >
          {!offering || offering.term === null ? (
            <option value="">{offering ? 'ไม่ระบุภาคเรียน' : 'เลือกภาคเรียน'}</option>
          ) : null}
          {Object.entries(TERM_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="รหัสวิชา *">
        <input
          name="course_code"
          maxLength={15}
          required
          placeholder="CS361"
          defaultValue={offering?.course_code ?? ''}
          className={inputClass}
        />
      </Field>
      <Field label="ตอนเรียน (section)">
        <input name="section_no" maxLength={10} defaultValue={offering?.section_no ?? ''} className={inputClass} />
      </Field>
      <Field label="ชื่อวิชา" className="col-span-2">
        <input name="title" maxLength={500} defaultValue={offering?.title ?? ''} className={inputClass} />
      </Field>
      <Field label="จำนวนนักศึกษา">
        <input
          name="student_count"
          type="number"
          min={0}
          defaultValue={offering?.student_count ?? ''}
          className={inputClass}
        />
      </Field>
      <Field label="หน่วยกิตสอน">
        <input
          name="credits"
          type="number"
          step="0.01"
          min={0}
          defaultValue={offering?.credits ?? ''}
          className={inputClass}
        />
      </Field>
      <ScheduleFields schedule={offering?.schedule} />
    </div>
  );
}
