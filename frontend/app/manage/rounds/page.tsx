import type { Metadata } from 'next';
import Link from 'next/link';

import { createRound } from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { CriteriaIndex, currentRound } from '@/components/manage/criteria-index';
import { RoundsRubricTabs } from '@/components/manage/rounds-rubric-tabs';
import { RoundFields } from '@/components/manage/round-fields';
import type { RoundStatus } from '@/components/manage/round-status';
import type { EvaluationRound } from '@/types/backend';
import { EmptyNote, Notice, PageHeader, Section, Table, Td, linkClass } from '@/components/manage/ui';
import { canManage, isAdmin, isLecturerOnly } from '@/lib/auth/permissions';
import { getRubricForm, listRounds, listRubricVersions } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatDate, formatDateTime } from '@/lib/backend/labels';

export const metadata: Metadata = { title: 'รอบประเมิน' };

/** Open, open but past its deadline, or closed: the same three states as the lecturer's list */
function roundState(round: EvaluationRound): RoundStatus {
  if (!round.is_open) return 'closed';
  return round.submit_due_at && new Date(round.submit_due_at) < new Date() ? 'overdue' : 'open';
}

export default async function RoundsPage() {
  const [rounds, versions, me] = await Promise.all([listRounds(), listRubricVersions(), getCurrentUser()]);
  const versionCode = new Map(versions.items.map((v) => [v.id, v.code]));
  // A plain lecturer cannot manage rounds: for them this page is where each round's criteria are read
  const ownOnly = isLecturerOnly(me);
  const current = ownOnly ? currentRound(rounds.items) : null;
  const currentForm = current ? await getRubricForm(current.rubric_version_id) : null;

  return (
    <div className="space-y-6">
      {isAdmin(me) ? <RoundsRubricTabs current="rounds" /> : null}
      <PageHeader
        title={ownOnly ? 'เกณฑ์ประเมิน' : 'รอบประเมิน'}
        description={
          ownOnly ? 'เกณฑ์ที่ใช้คิดคะแนนภาระงานของแต่ละรอบ เลือกรอบเพื่อดูเกณฑ์ทั้งหมด' : 'เปิด/ปิดรอบ ดูใบภาระงานในรอบ และสรุปคะแนน'
        }
      />

      {ownOnly ? (
        <CriteriaIndex
          rounds={rounds.items}
          current={current}
          form={currentForm}
          stateOf={roundState}
          versionCode={versionCode}
        />
      ) : (
        <Section title="รอบทั้งหมด">
          {rounds.items.length === 0 ? (
            <EmptyNote>ยังไม่มีรอบ</EmptyNote>
          ) : (
            <Table head={['รอบ', 'ช่วงผลงาน', 'ฉบับเกณฑ์', 'กำหนดส่ง', '']}>
              {rounds.items.map((round) => (
                <tr key={round.id}>
                  {/* A closed round recedes and says so where its deadline would be; no status badge */}
                  <Td className={`font-medium ${round.is_open ? 'text-ink' : 'text-ink-muted'}`}>
                    <Link href={`/manage/rounds/${round.id}`} className="hover:text-brand">
                      {round.name_th}
                    </Link>
                  </Td>
                  <Td>
                    {formatDate(round.period_start)} – {formatDate(round.period_end)}
                  </Td>
                  <Td>{versionCode.get(round.rubric_version_id) ?? '–'}</Td>
                  <Td>
                    {roundState(round) === 'closed' ? (
                      <span className="text-ink-muted">ปิดรอบแล้ว</span>
                    ) : (
                      <>
                        {formatDateTime(round.submit_due_at)}
                        {roundState(round) === 'overdue' ? (
                          <span className="block text-xs text-ink-muted">เลยกำหนดแล้ว</span>
                        ) : null}
                      </>
                    )}
                  </Td>
                  <Td>
                    <Link href={`/manage/rounds/${round.id}/criteria`} className={linkClass}>
                      ดูเกณฑ์
                    </Link>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </Section>
      )}

      {canManage(me) ? (
        <Section title="เปิดรอบใหม่">
          {versions.items.length === 0 ? (
            <Notice>
              ต้องมีเกณฑ์ภาระงานก่อน สร้างได้ที่{' '}
              <Link href="/manage/rubrics" className={linkClass}>
                เกณฑ์ภาระงาน
              </Link>
            </Notice>
          ) : (
            <ActionForm action={createRound} submitLabel="สร้างรอบ">
              <RoundFields versions={versions.items} />
            </ActionForm>
          )}
        </Section>
      ) : null}
    </div>
  );
}
