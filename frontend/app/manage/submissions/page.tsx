import type { Metadata } from 'next';
import Link from 'next/link';

import { RoundOverview } from '@/components/manage/round-overview';
import { StaffSheets, type SheetFilter } from '@/components/manage/staff-sheets';
import {
  EmptyNote,
  PageHeader,
  Pager,
  Section,
  StatusBadge,
  Table,
  Td,
  inputClass,
  intParam,
  linkClass,
  param,
  secondaryButtonClass,
  withQuery,
} from '@/components/manage/ui';
import {
  MAX_PAGE,
  PAGE_SIZE,
  listLecturers,
  listRounds,
  listRoundsWithState,
  listSubmissions,
} from '@/lib/backend/api';
import { canCreateSubmission, isLecturerOnly, isStaffOnly } from '@/lib/auth/permissions';
import { currentLecturerId, getCurrentUser } from '@/lib/backend/client';
import { SUBMISSION_STATUS_LABEL, formatDateTime, formatScore } from '@/lib/backend/labels';
import type { SubmissionStatus } from '@/types/backend';

export const metadata: Metadata = { title: 'ใบภาระงาน' };

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const me = await currentLecturerId();
  const user = await getCurrentUser().catch(() => null);
  // Staff have no sheet of their own: they read the department's, a round at a time
  if (user && isStaffOnly(user)) {
    return (
      <div className="space-y-6">
        <PageHeader title="ใบภาระงานอาจารย์" description="เลือกปี แล้วเปิดหรือ export ใบของอาจารย์ในสาขา" />
        <StaffSheets me={user} roundId={intParam(params.round_id)} filter={(param(params.filter) ?? '') as SheetFilter} />
      </div>
    );
  }
  // A plain lecturer has only their own sheets: no "all" scope to pick
  const ownOnly = isLecturerOnly(user);
  const scope = !ownOnly && param(params.scope) === 'all' ? 'all' : 'mine';
  const roundId = intParam(params.round_id);
  const status = param(params.status) as SubmissionStatus | undefined;
  const offset = intParam(params.offset) ?? 0;

  const canCreate = canCreateSubmission(user);
  const [rounds, lecturers, submissions, myRounds] = await Promise.all([
    scope === 'all' ? listRounds() : null,
    scope === 'all' ? listLecturers({ limit: MAX_PAGE }) : null,
    me
      ? listSubmissions({
          round_id: scope === 'all' ? roundId : undefined,
          status: scope === 'all' ? status || undefined : undefined,
          lecturer_id: scope === 'mine' ? me : undefined,
          offset: scope === 'all' ? offset : undefined,
        })
      : Promise.resolve(null),
    scope === 'mine' ? listRoundsWithState() : null,
  ]);
  const roundName = new Map(rounds?.items.map((round) => [round.id, round.name_th]));
  const lecturerName = new Map(lecturers?.items.map((l) => [l.lecturer_id, l.name_th]));

  return (
    <div className="space-y-10">
      <PageHeader title="ใบภาระงาน" />

      {!me ? (
        <EmptyNote>
          ต้อง <Link href="/manage/switch-user" className={linkClass}>เลือกผู้ใช้งาน</Link> ก่อน
        </EmptyNote>
      ) : (
        <>
          {scope === 'mine' && myRounds ? (
            <RoundOverview rounds={myRounds} mine={submissions?.items ?? []} mayCreate={canCreate} title="ทุกรอบ" />
          ) : null}

          {scope === 'all' && rounds ? (
          <Section title="ใบทั้งหมด">
            <form role="search" className="mb-4 flex flex-wrap gap-2">
              {ownOnly ? null : (
                <select name="scope" defaultValue={scope} className={`${inputClass} sm:w-44`} aria-label="ขอบเขต">
                  <option value="mine">เฉพาะของฉัน</option>
                  <option value="all">ทั้งหมด</option>
                </select>
              )}
              <select name="round_id" defaultValue={roundId ?? ''} className={`${inputClass} sm:w-56`} aria-label="รอบ">
                <option value="">ทุกรอบ</option>
                {rounds.items.map((round) => (
                  <option key={round.id} value={round.id}>
                    {round.name_th}
                    {round.is_open ? ' (เปิด)' : ''}
                  </option>
                ))}
              </select>
              <select name="status" defaultValue={status ?? ''} className={`${inputClass} sm:w-56`} aria-label="สถานะ">
                <option value="">ทุกสถานะ</option>
                {Object.entries(SUBMISSION_STATUS_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <button type="submit" className={secondaryButtonClass}>กรอง</button>
            </form>

            {!submissions || submissions.items.length === 0 ? (
              <EmptyNote>ไม่พบใบภาระงาน</EmptyNote>
            ) : (
              <Table head={['อาจารย์', 'รอบ', 'สถานะ', 'คะแนนหลังตัดเพดาน', 'ส่งเมื่อ', '']}>
                {submissions.items.map((submission) => (
                  <tr key={submission.id}>
                    <Td className="font-medium text-ink">{lecturerName.get(submission.lecturer_id) ?? '–'}</Td>
                    <Td>{roundName.get(submission.round_id) ?? `#${submission.round_id}`}</Td>
                    <Td><StatusBadge status={submission.status} /></Td>
                    <Td>{formatScore(submission.capped_total)}</Td>
                    <Td>{formatDateTime(submission.submitted_at)}</Td>
                    <Td>
                      <Link href={`/manage/submissions/${submission.id}`} className={linkClass}>เปิด</Link>
                    </Td>
                  </tr>
                ))}
              </Table>
            )}
            {submissions ? (
              <Pager
                total={submissions.meta.total}
                limit={PAGE_SIZE}
                offset={offset}
                hrefFor={(next) =>
                  withQuery('/manage/submissions', { scope, round_id: roundId, status, offset: next })
                }
              />
            ) : null}
          </Section>
          ) : null}
        </>
      )}
    </div>
  );
}
