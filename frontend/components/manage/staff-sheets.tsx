import { Download } from 'lucide-react';
import Link from 'next/link';

import { EmptyNote, StatusBadge, Tabs, Table, Td, linkClass, withQuery } from '@/components/manage/ui';
import { MAX_PAGE, listLecturers, listRounds, listSubmissions } from '@/lib/backend/api';
import { formatDateTime, formatScore } from '@/lib/backend/labels';
import type { Me } from '@/types/backend';

const PATH = '/manage/submissions';

/**
 * Department staff read the lecturers' sheets round by round: pick a year, then every lecturer of
 * their department with that round's sheet (or none yet), to open it or export it as CSV.
 */
export async function StaffSheets({ me, roundId }: { me: Me; roundId: number | undefined }) {
  const rounds = (await listRounds()).items.toSorted((a, b) => b.academic_year - a.academic_year);
  const round = rounds.find((r) => r.id === roundId) ?? rounds[0];
  if (!round) return <EmptyNote>ยังไม่มีรอบประเมิน</EmptyNote>;

  const [lecturers, sheets] = await Promise.all([
    listLecturers({ department_id: me.lecturer.department_id ?? undefined, is_active: true, limit: MAX_PAGE }),
    listSubmissions({ round_id: round.id, limit: MAX_PAGE }),
  ]);
  const sheetOf = new Map(sheets.items.map((sheet) => [sheet.lecturer_id, sheet]));
  const people = lecturers.items.filter((lecturer) => lecturer.lecturer_id !== me.lecturer.lecturer_id);
  const filed = people.filter((lecturer) => sheetOf.has(lecturer.lecturer_id)).length;

  return (
    <div>
      <Tabs
        current={withQuery(PATH, { round_id: round.id })}
        items={rounds.map((r) => ({ href: withQuery(PATH, { round_id: r.id }), label: `ปี ${r.academic_year}` }))}
      />
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold text-ink">{round.name_th}</h2>
        <p className="text-sm text-ink-muted tabular-nums">
          มีใบ {filed} จาก {people.length} คน
        </p>
      </div>
      {people.length === 0 ? (
        <EmptyNote>ไม่มีอาจารย์ในสาขาของคุณ</EmptyNote>
      ) : (
        <Table head={['อาจารย์', 'สถานะ', 'คะแนนหลังตัดเพดาน', 'ส่งเมื่อ', '']}>
          {people.map((lecturer) => {
            const sheet = sheetOf.get(lecturer.lecturer_id);
            return (
              <tr key={lecturer.lecturer_id}>
                <Td className="font-medium text-ink">{lecturer.name_th}</Td>
                <Td>
                  {sheet ? <StatusBadge status={sheet.status} /> : <span className="text-ink-muted">ยังไม่มีใบ</span>}
                </Td>
                <Td>{sheet ? formatScore(sheet.capped_total) : '–'}</Td>
                <Td>{sheet ? formatDateTime(sheet.submitted_at) : '–'}</Td>
                <Td>
                  {sheet ? (
                    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <Link href={`${PATH}/${sheet.id}`} className={linkClass}>
                        เปิด
                      </Link>
                      <a
                        href={`${PATH}/${sheet.id}/export`}
                        download
                        className={`${linkClass} inline-flex items-center gap-1`}
                      >
                        <Download aria-hidden size={14} strokeWidth={1.75} />
                        Export
                      </a>
                    </span>
                  ) : null}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}
