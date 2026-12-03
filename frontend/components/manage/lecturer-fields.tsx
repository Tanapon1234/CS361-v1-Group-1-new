import type { ReactNode } from 'react';

import { Field, inputClass } from '@/components/manage/ui';
import type { Department, Lecturer } from '@/types/backend';

/** Staff edit everything; a lecturer on their own page edits name and contact, affiliation is staff-only */
export type LecturerFieldsMode = 'staff' | 'self';

/** One labelled group: its name on the left on wide screens, its inputs on the right */
function Group({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="grid gap-x-8 gap-y-4 border-t border-line-soft py-6 first:border-t-0 first:pt-0 sm:grid-cols-[10rem_1fr]"
    >
      <div>
        <h3 id={id} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        {note ? <p className="mt-1 text-xs leading-relaxed text-ink-muted">{note}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A staff-only value shown as text where its input would be */
function Value({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="text-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="mt-1 text-ink">{children || <span className="text-ink-muted">–</span>}</dd>
    </div>
  );
}

/** Inputs shared by the create and edit lecturer forms */
export function LecturerFields({
  lecturer,
  departments,
  mode = 'staff',
  staffAccount = false,
}: {
  lecturer?: Lecturer;
  departments: Department[];
  mode?: LecturerFieldsMode;
  /** Department staff (เจ้าหน้าที่): no academic rank, not listed on the faculty site */
  staffAccount?: boolean;
}) {
  const department = departments.find((d) => d.id === lecturer?.department_id);
  const staff = mode === 'staff';
  return (
    <div>
      <Group id="lecturer-name" title="ชื่อ">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ชื่อ (ไทย) *">
            <input name="name_th" required maxLength={255} defaultValue={lecturer?.name_th} className={inputClass} />
          </Field>
          <Field label="ชื่อ (อังกฤษ)">
            <input name="name_en" maxLength={255} defaultValue={lecturer?.name_en ?? ''} className={inputClass} />
          </Field>
        </div>
      </Group>

      <Group
        id="lecturer-affiliation"
        title="สังกัด"
        note={
          staffAccount
            ? staff
              ? undefined
              : 'แก้ได้เฉพาะผู้ดูแลระบบ'
            : staff
              ? 'ตำแหน่งทางวิชาการใช้เป็น rank ของใบภาระงาน และต้องมีสาขาก่อนสร้างใบ'
              : 'แก้ได้เฉพาะเจ้าหน้าที่'
        }
      >
        {staff ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {staffAccount ? null : (
              <Field label="ตำแหน่งทางวิชาการ">
                <input
                  name="rank"
                  maxLength={100}
                  placeholder="เช่น ผู้ช่วยศาสตราจารย์"
                  defaultValue={lecturer?.rank ?? ''}
                  className={inputClass}
                />
              </Field>
            )}
            <Field label="สาขาวิชา">
              <select name="department_id" defaultValue={lecturer?.department_id ?? ''} className={inputClass}>
                <option value="">ไม่ระบุ</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name_th}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="อีเมล *" className="sm:col-span-2">
              <input name="email" type="email" required defaultValue={lecturer?.email} className={inputClass} />
            </Field>
          </div>
        ) : (
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {staffAccount ? null : <Value label="ตำแหน่งทางวิชาการ">{lecturer?.rank}</Value>}
            <Value label="สาขาวิชา">{department?.name_th}</Value>
            <Value label="อีเมล">{lecturer?.email}</Value>
          </dl>
        )}
      </Group>

      <Group id="lecturer-contact" title="ติดต่อ" note={staffAccount ? undefined : 'แสดงบนหน้าอาจารย์ของเว็บคณะ'}>
        <div className="grid grid-cols-[1fr_7rem] gap-4 sm:grid-cols-[1fr_1fr_8rem]">
          <Field label="ห้องทำงาน" className="col-span-2 sm:col-span-1">
            <input name="office" maxLength={255} defaultValue={lecturer?.office ?? ''} className={inputClass} />
          </Field>
          <Field label="โทรศัพท์">
            <input name="phone" type="tel" maxLength={50} defaultValue={lecturer?.phone ?? ''} className={inputClass} />
          </Field>
          <Field label="เบอร์ต่อ">
            <input
              name="phone_extension"
              inputMode="numeric"
              maxLength={50}
              defaultValue={lecturer?.phone_extension ?? ''}
              className={inputClass}
            />
          </Field>
        </div>
      </Group>

      {staff ? (
        <Group
          id="lecturer-account"
          title="บัญชีเข้าสู่ระบบ"
          note={lecturer ? 'ระบบผูกให้เองด้วยอีเมลตอนเข้าสู่ระบบครั้งแรก' : 'ไม่บังคับ ระบบผูกให้เองด้วยอีเมลตอนเข้าสู่ระบบครั้งแรก'}
        >
          <Field label="Cognito sub" hint={lecturer ? 'เว้นว่างเพื่อคงค่าเดิม (ระบบไม่แสดงค่าที่บันทึกไว้)' : undefined}>
            <input name="cognito_sub" maxLength={64} autoComplete="off" className={`${inputClass} font-mono`} />
          </Field>
        </Group>
      ) : null}
    </div>
  );
}
