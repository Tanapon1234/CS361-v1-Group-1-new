import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PrintButton } from '@/components/manage/print-button';
import { PageHeader } from '@/components/manage/ui';
import {
  getLecturer,
  getRound,
  getRubricForm,
  getSubmission,
  getSubmissionSummary,
  listDepartments,
} from '@/lib/backend/api';
import { RANK_LABEL, UNIT_LABEL } from '@/lib/backend/labels';
import type { CategoryScore, Entry, RubricFormCategory, RubricFormSection } from '@/types/backend';

export const metadata: Metadata = { title: 'แบบฟอร์มรายงานผลการปฏิบัติงาน' };

/**
 * A workload sheet laid out like the faculty's paper form
 * (แบบฟอร์มรายงานผลการปฏิบัติงานของอาจารย์): a summary page with signature lines, then every
 * section of the round's rubric in code order with its numbered item list and the sheet's lines.
 * The browser's print dialog saves it as PDF (#404).
 */

const number2 = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number1 = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plain = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 4 });

const n2 = (value: number | null | undefined) => (value == null ? '' : number2.format(value));
const n1 = (value: number | null | undefined) => (value == null ? '' : number1.format(value));
const np = (value: number | null | undefined) => (value == null ? '' : plain.format(value));

function thaiDate(value: string | null | undefined): string {
  if (!value) return '–';
  return new Date(value).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
}

function allSections(sections: RubricFormSection[]): RubricFormSection[] {
  return sections.flatMap((section) => [section, ...allSections(section.children)]);
}

/**
 * A section's score after its cap: its own lines plus its sub-sections' capped scores, at most
 * `cap`. Mirrors the backend's scoring (app/v3/services/scoring.py), which does not send it.
 */
function cappedScore(section: RubricFormSection, entriesOf: Map<number, Entry[]>): number {
  const own = section.items.reduce(
    (acc, item) => acc + (entriesOf.get(item.id) ?? []).reduce((sum, entry) => sum + entry.score, 0),
    0
  );
  const total = own + section.children.reduce((acc, child) => acc + cappedScore(child, entriesOf), 0);
  return section.cap == null ? total : Math.min(total, section.cap);
}

/** What the line is about: the course (and section) for teaching, else its title */
function lineLabel(entry: Entry): string {
  const course = [entry.course_code, entry.section_no ? `ตอน ${entry.section_no}` : null].filter(Boolean).join(' ');
  return [course, entry.title].filter(Boolean).join(' ') || '–';
}

const cell = 'border border-black px-1.5 py-0.5 align-top';
const head = `${cell} bg-[#9fd3e0] text-center font-semibold`;
const total = `${cell} bg-[#fff9c4] font-semibold`;

export default async function SubmissionPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const submission = await getSubmission(id);
  if (!submission) notFound();

  const round = await getRound(submission.round_id);
  const [form, summary, owner, departments] = await Promise.all([
    round ? getRubricForm(round.rubric_version_id) : Promise.resolve(null),
    getSubmissionSummary(id),
    getLecturer(submission.lecturer_id),
    listDepartments(),
  ]);
  if (!form) notFound();

  const department = departments.items.find((d) => d.id === submission.department_snapshot);
  const scoreOf = new Map<number, CategoryScore>(summary.categories.map((score) => [score.category_id, score]));
  const entriesOf = new Map<number, Entry[]>();
  for (const entry of submission.entries.toSorted((a, b) => a.sort_order - b.sort_order)) {
    entriesOf.set(entry.item_id, [...(entriesOf.get(entry.item_id) ?? []), entry]);
  }
  const categories = form.categories.toSorted((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="sheet-print">
      {/* The site and management chrome carry print:hidden; this hides the page's own header */}
      <style>{`
        @page { size: A4; margin: 12mm 10mm; }
        @media print {
          .sheet-print .screen-only { display: none; }
          .sheet-print tr, .sheet-print .keep { break-inside: avoid; }
          .sheet-print .page { break-before: page; }
          .sheet-print { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="screen-only">
        <PageHeader
          title="แบบฟอร์มรายงานผลการปฏิบัติงาน"
          description="ใบภาระงานในรูปแบบฟอร์มของคณะ กดปุ่มแล้วเลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์"
          back={{ href: `/manage/submissions/${id}`, label: 'ใบภาระงาน' }}
          actions={<PrintButton />}
        />
      </div>

      <div className="mx-auto max-w-[190mm] bg-white text-[11px] leading-snug text-black">
        {/* --- page 1: who, when, and the five categories --------------------------------- */}
        <section className="keep">
          <h1 className="text-center text-sm font-bold">แบบฟอร์มรายงานผลการปฏิบัติงานของอาจารย์คณะวิทยาศาสตร์และเทคโนโลยี</h1>
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
            <p>
              <span className="font-semibold">สำหรับเลื่อนเงินเดือน</span>{' '}
              <span className="text-[#c00000]">{thaiDate(round?.salary_effective_on)}</span>
            </p>
            <p>
              <span className="font-semibold">ช่วงเวลาผลงาน</span>{' '}
              <span className="text-[#c00000]">
                {thaiDate(round?.period_start)} – {thaiDate(round?.period_end)}
              </span>
            </p>
            <p>ชื่อ-สกุล {owner?.name_th ?? '–'}</p>
            <p>ตำแหน่ง {RANK_LABEL[submission.rank_snapshot]}</p>
            <p className="col-span-2">สาขาวิชา {department?.name_th ?? '–'}</p>
          </div>

          <h2 className="mt-4 font-bold">สรุปรวมคะแนน {categories.length} หมวด</h2>
          <table className="mt-1 w-full border-collapse">
            <thead>
              <tr>
                <th className={head}>หมวดที่</th>
                <th className={head}>ภาระงาน</th>
                <th className={head}>คะแนนที่ได้จริง</th>
                <th className={head}>คะแนนที่นำมาคำนวณ</th>
                <th className={head}>เพดาน</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => {
                const score = scoreOf.get(category.id);
                return (
                  <tr key={category.id}>
                    <td className={`${cell} text-center`}>{category.code}</td>
                    <td className={cell}>{category.name_th}</td>
                    <td className={`${cell} text-right`}>{n1(score?.raw_score ?? 0)}</td>
                    <td className={`${cell} text-right`}>{n1(score?.capped_score ?? 0)}</td>
                    <td className={`${cell} text-right`}>{np(category.cap)}</td>
                  </tr>
                );
              })}
              <tr>
                <td className={cell} />
                <td className={total}>รวมทั้งหมด</td>
                <td className={`${total} text-right`}>{n1(summary.raw_total)}</td>
                <td className={`${total} text-right`}>{n1(summary.capped_total)}</td>
                <td className={`${cell} text-right`}>{np(summary.overall_cap)}</td>
              </tr>
              <tr>
                <td className={cell} />
                <td className={cell} colSpan={3}>
                  คะแนนต่ำสุดไม่น้อยกว่า
                </td>
                <td className={`${cell} text-right`}>{np(summary.min_required)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2">
            รวมหน่วยกิตสอนและปฏิบัติการ <strong>{n2(summary.teaching_credits)}</strong> หน่วยกิต (ไม่ต่ำกว่า{' '}
            {np(summary.min_teaching_credits)} หน่วยกิต)
          </p>

          <div className="mt-6 space-y-3">
            <p>ลงนาม.............................................. ผู้ปฏิบัติงาน &nbsp; วันที่ส่ง.............................</p>
            <p>ลงนาม.............................................. ผู้รับฟอร์ม &nbsp;&nbsp;&nbsp; วันที่รับ.............................</p>
          </div>
          <div className="mt-6 space-y-3 border border-black p-4">
            <p>ลงนาม.................................................... ประธานกรรมการระดับสาขาวิชา</p>
            {Array.from({ length: 7 }, (_, index) => (
              <p key={index}>ลงนาม.................................................... กรรมการระดับสาขาวิชา</p>
            ))}
            <p>วันที่ส่งคณะ..............................................</p>
          </div>
          {form.approved_meeting || form.approved_on ? (
            <p className="mt-4 text-center text-[10px] text-[#c00000]">
              กรอบภาระงาน ผ่านมติที่ประชุม {form.approved_meeting ?? ''}
              {form.approved_on ? ` เมื่อวันที่ ${thaiDate(form.approved_on)}` : ''} (เกณฑ์ {form.code})
            </p>
          ) : null}
        </section>

        {/* --- one page per category ------------------------------------------------------ */}
        {categories.map((category) => (
          <CategoryPages
            key={category.id}
            category={category}
            score={scoreOf.get(category.id)}
            entriesOf={entriesOf}
            teachingCredits={category.sort_order === categories[0]?.sort_order ? summary.teaching_credits : null}
            minTeachingCredits={summary.min_teaching_credits}
          />
        ))}
      </div>
    </div>
  );
}

function CategoryPages({
  category,
  score,
  entriesOf,
  teachingCredits,
  minTeachingCredits,
}: {
  category: RubricFormCategory;
  score: CategoryScore | undefined;
  entriesOf: Map<number, Entry[]>;
  teachingCredits: number | null;
  minTeachingCredits: number;
}) {
  const sections = allSections(category.sections.toSorted((a, b) => a.sort_order - b.sort_order));
  return (
    <section className="page pt-6">
      <h2 className="text-sm font-bold">
        หมวด {category.code} &nbsp; {category.name_th}
      </h2>
      <p className="mb-2">คะแนนในหมวดนี้ไม่เกิน {np(category.cap)} คะแนน</p>

      {sections.length === 0 ? <p className="italic">หมวดนี้ไม่มีหัวข้อย่อยในเกณฑ์</p> : null}
      {sections.map((section) => (
        <SectionTable key={section.id} section={section} entriesOf={entriesOf} />
      ))}

      {teachingCredits !== null ? (
        <p className="keep mt-3">
          รวมหน่วยกิตงานสอนบรรยายและปฏิบัติการ ตรี โท และเอก <strong>{n2(teachingCredits)}</strong> หน่วยกิต
          (ต้องไม่ต่ำกว่า {np(minTeachingCredits)} หน่วยกิต)
        </p>
      ) : null}
      <table className="keep mt-3 w-2/3 border-collapse">
        <tbody>
          <tr>
            <td className={`${cell} bg-[#e6b8b7] font-semibold`}>
              รวมคะแนน{category.name_th} หมวด {category.code} ทั้งหมด
            </td>
            <td className={`${cell} w-24 bg-[#e6b8b7] text-right font-semibold`}>{n1(score?.raw_score ?? 0)}</td>
          </tr>
          <tr>
            <td className={total}>คะแนนหมวด{category.name_th}ที่นำไปใช้คำนวณ</td>
            <td className={`${total} text-right`}>{n1(score?.capped_score ?? 0)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function SectionTable({ section, entriesOf }: { section: RubricFormSection; entriesOf: Map<number, Entry[]> }) {
  const items = section.items;
  const title = (
    <h3 className="mt-4 font-semibold">
      {section.code} {section.name_th}
      {section.cap != null ? ` (ไม่เกิน ${np(section.cap)} คะแนน)` : ''}
      {section.max_entries != null ? ` (ไม่เกิน ${section.max_entries} รายการ)` : ''}
    </h3>
  );
  // A heading-only section (2.3 over 2.3.1 ...) has no items of its own
  if (items.length === 0) return title;

  const lines = items.flatMap((item, index) =>
    (entriesOf.get(item.id) ?? []).map((entry) => ({ entry, item, type: index + 1 }))
  );
  const participation = items.some((item) => item.uses_participation);
  const credits = items.some((item) => item.counts_teaching_credit);
  const sum = lines.reduce((acc, { entry }) => acc + entry.score, 0);
  const creditSum = lines.reduce((acc, { entry }) => acc + (entry.credits ?? 0), 0);
  const columns = 7 + (participation ? 1 : 0) + (credits ? 1 : 0);

  return (
    <div>
      {title}
      <table className="mt-1 w-full border-collapse">
        <thead>
          <tr>
            <th className={`${head} w-[34%]`}>ลักษณะงาน</th>
            <th className={head}>รายการ / ชื่อเรื่อง</th>
            <th className={`${head} text-[#c00000]`}>ชนิด*</th>
            <th className={head}>จำนวน</th>
            {participation ? <th className={head}>% การมีส่วนร่วม</th> : null}
            <th className={head}>น้ำหนัก</th>
            <th className={head}>คะแนน</th>
            {credits ? <th className={`${head} text-[#c00000]`}>หน่วยกิต</th> : null}
            <th className={`${head} text-[#c00000]`}>เอกสารอ้างอิง</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.max(items.length, lines.length, 1) }, (_, row) => {
            const item = items[row];
            const line = lines[row];
            return (
              <tr key={row}>
                <td className={cell}>{item ? `${row + 1} ${item.label_th}` : ''}</td>
                <td className={`${cell} bg-[#daeef3]`}>
                  {line ? (
                    <>
                      {lineLabel(line.entry)}
                      {line.entry.confirmed_by_owner ? null : (
                        <span className="ml-1 text-[#c00000]">(รออาจารย์ยืนยัน)</span>
                      )}
                    </>
                  ) : null}
                </td>
                <td className={`${cell} bg-[#daeef3] text-center`}>{line?.type ?? ''}</td>
                <td className={`${cell} bg-[#daeef3] text-right`}>
                  {line ? `${np(line.entry.quantity)} ${UNIT_LABEL[line.item.unit]}` : ''}
                </td>
                {participation ? (
                  <td className={`${cell} bg-[#daeef3] text-right`}>
                    {line && line.item.uses_participation ? np(line.entry.participation_pct) : ''}
                  </td>
                ) : null}
                <td className={`${cell} text-right`}>{line ? np(line.entry.weight_applied) : ''}</td>
                <td className={`${cell} text-right`}>{line ? n2(line.entry.score) : ''}</td>
                {credits ? (
                  <td className={`${cell} text-right text-[#c00000]`}>{line ? n2(line.entry.credits ?? 0) : ''}</td>
                ) : null}
                <td className={`${cell} bg-[#daeef3]`}>{line?.entry.note ?? ''}</td>
              </tr>
            );
          })}
          <tr>
            <td className={total} colSpan={columns - (credits ? 3 : 2)}>
              รวม {section.code}
            </td>
            <td className={`${total} text-right`}>{n2(sum)}</td>
            {credits ? <td className={`${total} text-right text-[#c00000]`}>{n2(creditSum)}</td> : null}
            <td className={cell} />
          </tr>
          {section.cap != null ? (
            <tr>
              <td className={total} colSpan={columns - (credits ? 3 : 2)}>
                คะแนน {section.code} ที่นำไปใช้คำนวณ (ไม่เกิน {np(section.cap)} คะแนน)
              </td>
              <td className={`${total} text-right`}>{n2(cappedScore(section, entriesOf))}</td>
              {credits ? <td className={cell} /> : null}
              <td className={cell} />
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
