import Link from 'next/link';

import { RoundStatusMark } from '@/components/manage/round-status';
import type { RoundStatus } from '@/components/manage/round-status';
import { EmptyNote, StatusBadge, buttonClass, rowHoverClass, secondaryButtonClass } from '@/components/manage/ui';
import type { EvaluationRound, MyReviewAssignment } from '@/types/backend';

/**
 * The reviewer's own work, one list per evaluation round (newest first): the lecturers assigned
 * to them in that round, each with the sheet, its verdict and what is still waiting.
 */
export function ReviewRounds({
  rounds,
  assignments,
}: {
  rounds: { round: EvaluationRound; state: RoundStatus }[];
  assignments: MyReviewAssignment[];
}) {
  if (assignments.length === 0) {
    return <EmptyNote>ไม่มีอาจารย์ในสถานะนี้</EmptyNote>;
  }
  const byRound = new Map<number, MyReviewAssignment[]>();
  for (const assignment of assignments) {
    byRound.set(assignment.round_id, [...(byRound.get(assignment.round_id) ?? []), assignment]);
  }
  const ordered = [...byRound.entries()].sort(([a], [b]) => b - a);

  return (
    <div className="space-y-8">
      {ordered.map(([roundId, people]) => {
        const found = rounds.find(({ round }) => round.id === roundId);
        const closed = found?.state === 'closed';
        const waiting = closed ? 0 : people.filter((p) => p.submission_status === 'submitted').length;
        return (
          <section key={roundId} aria-label={found?.round.name_th ?? `รอบ #${roundId}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2">
              <h3 className="text-base font-semibold text-ink">{found?.round.name_th ?? `รอบ #${roundId}`}</h3>
              {found ? <RoundStatusMark status={found.state} /> : null}
              <span className="text-[13px] text-ink-muted tabular-nums">
                ต้องตรวจ {people.length} คน · รอคุณตรวจ {waiting} ใบ{closed ? ' · รอบปิดแล้ว ดูได้อย่างเดียว' : ''}
              </span>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {people.map((person) => {
                const toReview = person.submission_status === 'submitted' && !closed;
                const open = person.submission_id && person.submission_status !== 'draft';
                return (
                  <li key={person.reviewee_id} className={`${rowHoverClass} flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5`}>
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="font-medium text-ink">{person.reviewee_name_th}</p>
                      {open ? null : (
                        <p className="text-[13px] text-ink-muted">
                          {person.submission_status === 'draft'
                            ? 'ใบยังเป็นร่าง ตรวจได้เมื่อเจ้าของใบส่งแล้ว'
                            : 'ยังไม่ได้สร้างใบ ตรวจได้เมื่อเจ้าของใบส่งแล้ว'}
                        </p>
                      )}
                    </div>
                    {person.submission_status ? (
                      <StatusBadge status={person.submission_status} />
                    ) : (
                      <span className="text-[13px] text-ink-muted">ยังไม่ได้ส่งใบ</span>
                    )}
                    {open ? (
                      <Link
                        href={`/manage/submissions/${person.submission_id}`}
                        className={`${toReview ? buttonClass : secondaryButtonClass} w-full whitespace-nowrap sm:w-auto`}
                      >
                        {toReview ? 'ตรวจใบนี้' : 'เปิดใบ'}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
