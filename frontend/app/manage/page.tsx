import type { Metadata } from 'next';
import Link from 'next/link';

import { NextTaskPanel, pickNextTask } from '@/components/manage/next-task';
import { Notice, PageHeader, Section, buttonClass, linkClass } from '@/components/manage/ui';
import { CategoryLegend, YearStackedChart } from '@/components/manage/work-charts';
import { RoundSheetList } from '@/components/manage/round-sheet-list';
import { canCreateSubmission } from '@/lib/auth/permissions';
import { getLecturerWork, getMe, listRoundsWithState, listSubmissions, settle } from '@/lib/backend/api';
import { currentLecturerId } from '@/lib/backend/client';
import {
  POSITION_LABEL,
  SIGNER_ROLE_LABEL,
  formatDate,
} from '@/lib/backend/labels';
import { summarizeWork } from '@/lib/work-summary';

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

  const [me, mine, rounds, work] = await Promise.all([
    getMe(),
    listSubmissions({ lecturer_id: lecturerId }),
    listRoundsWithState(),
    settle(getLecturerWork(lecturerId, {})),
  ]);
  const summary = work.data ? summarizeWork(work.data) : null;
  const mayCreate = canCreateSubmission(me);
  const task = pickNextTask(rounds, mine.items);
  const otherRounds = rounds.filter(({ round }) => round.id !== task?.entry.round.id);
  // Nothing to say for an ordinary lecturer: no position and only their own signing role
  const showPositions = me.positions.length > 0;
  const signsBeyondOwn = me.signer_roles.some((role) => role !== 'performer');

  return (
    <div className="space-y-10">
      <PageHeader
        title="ภาพรวม"
        description={[me.lecturer.name_th, me.lecturer.rank].filter(Boolean).join(' · ')}
      />

      {task ? <NextTaskPanel task={task} mayCreate={mayCreate} /> : null}

      <Section
        title="รอบประเมินอื่น"
        actions={
          <Link href="/manage/submissions" className={`${linkClass} text-sm`}>
            ใบภาระงานทั้งหมด
          </Link>
        }
      >
        <RoundSheetList rounds={otherRounds} mine={mine.items} mayCreate={mayCreate} />
      </Section>

      {summary && summary.years.length > 0 ? (
        <Section
          title="ผลงานรายปี"
          description="นับเฉพาะใบที่ส่งแล้ว"
          actions={
            <Link href="/manage/summary" className={`${linkClass} text-sm`}>
              ดูสรุปเชิงลึก
            </Link>
          }
        >
          <div className="space-y-4">
            <YearStackedChart summary={summary} />
            <CategoryLegend summary={summary} years={summary.years.slice(-8)} />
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
