import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Notice, PageHeader, Section, buttonClass, linkClass } from '@/components/manage/ui';
import { RoundChart, RoundChartLegend } from '@/components/manage/round-chart';
import { RoundOverview } from '@/components/manage/round-overview';
import { canCreateSubmission, isStaffOnly } from '@/lib/auth/permissions';
import { getLecturerWork, getMe, listRoundsWithState, listSubmissions, settle } from '@/lib/backend/api';
import { currentLecturerId, getCurrentUser } from '@/lib/backend/client';
import {
  POSITION_LABEL,
  SIGNER_ROLE_LABEL,
  formatDate,
} from '@/lib/backend/labels';
import { categoriesOf, filterRounds } from '@/lib/round-summary';

export const metadata: Metadata = { title: 'ภาพรวมของฉัน' };

export default async function ManageHomePage() {
  const lecturerId = await currentLecturerId();
  if (!lecturerId) {
    return (
      <div className="space-y-6">
        <PageHeader title="ระบบจัดการ" description="ภาระงานประจำภาคและข้อมูลอาจารย์" />
        <Notice>เริ่มจากเลือกว่าจะใช้งานในนามอาจารย์ท่านไหน</Notice>
        <Link href="/manage/switch-user" className={buttonClass}>
          เลือกผู้ใช้งาน
        </Link>
      </div>
    );
  }
  // Staff have no work of their own to overview: their page is the lecturers' teaching data
  if (isStaffOnly(await getCurrentUser())) redirect('/manage/teaching-offerings');

  const [me, mine, rounds, work] = await Promise.all([
    getMe(),
    listSubmissions({ lecturer_id: lecturerId }),
    listRoundsWithState(),
    settle(getLecturerWork(lecturerId, {})),
  ]);
  // The latest six rounds, the same chart as the summary page (capped scores per round)
  const workRounds = work.data ? filterRounds(work.data.rounds, { status: 'all' }).slice(-6) : [];
  const mayCreate = canCreateSubmission(me);
  // Nothing to say for an ordinary lecturer: no position and only their own signing role
  const showPositions = me.positions.length > 0;
  const signsBeyondOwn = me.signer_roles.some((role) => role !== 'performer');

  return (
    <div className="space-y-10">
      <PageHeader
        title="ภาพรวม"
        description={[me.lecturer.name_th, me.lecturer.rank].filter(Boolean).join(' · ')}
      />

      <RoundOverview
        rounds={rounds}
        mine={mine.items}
        mayCreate={mayCreate}
        title="รอบประเมิน"
        actions={
          <Link href="/manage/submissions" className={`${linkClass} text-sm`}>
            ใบภาระงานทั้งหมด
          </Link>
        }
      />

      {workRounds.some((r) => r.submission !== null) ? (
        <Section
          title="สรุปภาระงานของฉัน"
          description="คะแนนหลังตัดเพดานแต่ละรอบ เทียบเกณฑ์ขั้นต่ำของรอบ"
          actions={
            <Link href="/manage/summary" className={`${linkClass} text-sm`}>
              ดูสรุปทั้งหมด
            </Link>
          }
        >
          <div className="space-y-4">
            <RoundChart rounds={workRounds} hrefOf={(id) => `/manage/summary?round=${id}#round`} />
            <RoundChartLegend categories={categoriesOf(workRounds)} />
          </div>
        </Section>
      ) : null}

      {showPositions || signsBeyondOwn ? (
        <Section title={showPositions ? 'ตำแหน่งและสิทธิ์ลงนาม' : 'สิทธิ์ลงนามของฉัน'}>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {me.positions.map((position) => (
              <div key={position.id}>
                <dt className="font-medium text-ink">{POSITION_LABEL[position.position]}</dt>
                <dd className="text-ink-muted">ตั้งแต่ {formatDate(position.start_date)}</dd>
              </div>
            ))}
            <div>
              <dt className="font-medium text-ink">ลงนามในใบภาระงานได้ในฐานะ</dt>
              <dd className="text-ink-muted">{me.signer_roles.map((role) => SIGNER_ROLE_LABEL[role]).join(' · ')}</dd>
            </div>
          </dl>
        </Section>
      ) : null}
    </div>
  );
}
