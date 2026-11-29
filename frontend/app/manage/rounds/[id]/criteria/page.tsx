import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CategoryBlock, CategoryCaps } from '@/components/manage/rubric-view';
import { EmptyNote, PageHeader, Stat, linkClass } from '@/components/manage/ui';
import { isAdmin, isLecturerOnly } from '@/lib/auth/permissions';
import { getRound, getRubricForm } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatDate, formatNumber } from '@/lib/backend/labels';

export const metadata: Metadata = { title: 'เกณฑ์ของรอบ' };

/** Read-only criteria of the rubric version a round uses; open to every signed-in user */
export default async function RoundCriteriaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const roundId = Number.parseInt(id, 10);
  const round = Number.isFinite(roundId) ? await getRound(roundId) : null;
  if (!round) notFound();
  const [form, me] = await Promise.all([getRubricForm(round.rubric_version_id), getCurrentUser()]);
  if (!form) notFound();

  return (
    <div className="max-w-4xl space-y-10">
      <PageHeader
        title={`เกณฑ์ของ${round.name_th}`}
        description={`ฉบับ ${form.code}${form.approved_meeting ? ` · อนุมัติ ${form.approved_meeting}` : ''}${form.approved_on ? ` (${formatDate(form.approved_on)})` : ''}`}
        back={{ href: '/manage/rounds', label: isLecturerOnly(me) ? 'เกณฑ์ประเมิน' : 'รอบประเมิน' }}
      />

      <section aria-labelledby="pass-heading" className="space-y-6">
        <h2 id="pass-heading" className="sr-only">
          เกณฑ์ผ่านและวิธีคิดคะแนน
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="คะแนนขั้นต่ำที่ต้องได้" value={formatNumber(form.min_required)} />
          <Stat label="หน่วยกิตสอนขั้นต่ำ" value={formatNumber(form.min_teaching_credits)} />
          <Stat label="ทั้งใบนับได้ไม่เกิน" value={formatNumber(form.overall_cap)} />
          <Stat
            label="คะแนนฐาน"
            value={formatNumber(form.base_points)}
            hint={`น้ำหนัก 1 = ${formatNumber(form.base_points)} คะแนน`}
          />
        </div>
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium text-ink">คะแนนของแต่ละแถว</dt>
            <dd className="mt-0.5 text-ink-muted">คะแนนต่อหน่วย × จำนวน และคูณสัดส่วนการมีส่วนร่วม (%) ถ้าข้อนั้นคิดตามสัดส่วน</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">ข้อที่ผู้บริหารให้ค่า</dt>
            <dd className="mt-0.5 text-ink-muted">ได้ 0 คะแนนจนกว่าจะมีผู้ประเมิน แล้วใช้ค่าที่ให้ในช่วงที่กำหนด</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">เพดาน</dt>
            <dd className="mt-0.5 text-ink-muted">
              ตัดทีละชั้น: ข้อ แล้วหมวด แล้วทั้งใบไม่เกิน {formatNumber(form.overall_cap)} คะแนน
            </dd>
          </div>
          <div>
            <dt className="font-medium text-ink">ผ่านเกณฑ์</dt>
            <dd className="mt-0.5 text-ink-muted">
              คะแนนหลังตัดเพดานถึง {formatNumber(form.min_required)} และหน่วยกิตสอนถึง{' '}
              {formatNumber(form.min_teaching_credits)}
            </dd>
          </div>
        </dl>
      </section>

      {form.categories.length === 0 ? (
        <EmptyNote>เกณฑ์ฉบับนี้ยังไม่มีหมวด</EmptyNote>
      ) : (
        <nav aria-label="หมวดของเกณฑ์">
          <h2 className="mb-2 text-sm font-semibold text-ink">เพดานแต่ละหมวด</h2>
          <CategoryCaps categories={form.categories} hrefFor={(category) => `#category-${category.id}`} />
        </nav>
      )}

      {form.categories.map((category) => (
        <CategoryBlock key={category.id} category={category} basePoints={form.base_points} />
      ))}

      {isAdmin(me) ? (
        <p className="text-sm">
          <Link href={`/manage/rubrics/${form.id}`} className={linkClass}>
            แก้ไขเกณฑ์ฉบับนี้
          </Link>
        </p>
      ) : null}
    </div>
  );
}
