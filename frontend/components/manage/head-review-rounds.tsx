import Link from 'next/link';

import type { RoundStatus } from '@/components/manage/round-status';
import { EmptyNote, StatusBadge, buttonClass, rowHoverClass } from '@/components/manage/ui';
import type { EvaluationRound, Submission } from '@/types/backend';

export interface HeadSheet {
  submission: Submission;
  lecturerName: string;
  /** No reviewer is assigned in this round, so the head checks it first */
  noReviewer: boolean;
}

/** What waits for the department head, one card per evaluation round (newest first). */
export function HeadReviewRounds({
  rounds,
  sheets,
}: {
  rounds: { round: EvaluationRound; state: RoundStatus }[];
  sheets: HeadSheet[];
}) {
  if (sheets.length === 0) {
    return <EmptyNote>ตอนนี้ไม่มีใบที่รอหัวหน้าสาขาตรวจ</EmptyNote>;
  }
  const byRound = new Map<number, HeadSheet[]>();
  for (const sheet of sheets) {
    const id = sheet.submission.round_id;
    byRound.set(id, [...(byRound.get(id) ?? []), sheet]);
  }
  const ordered = [...byRound.entries()].sort(([a], [b]) => b - a);

  return (
    <div className="space-y-8">
      {ordered.map(([roundId, items]) => {
        const found = rounds.find(({ round }) => round.id === roundId);
        return (
          <section key={roundId} aria-label={found?.round.name_th ?? `รอบ #${roundId}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2">
              <h3 className={`text-base font-semibold ${found?.state === 'closed' ? 'text-ink-muted' : 'text-ink'}`}>
                {found?.round.name_th ?? `รอบ #${roundId}`}
              </h3>
              <span className="text-[13px] text-ink-muted tabular-nums">
                รอคุณตรวจ {items.length} ใบ{found?.state === 'closed' ? ' · รอบปิดแล้ว' : ''}
              </span>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {items.map(({ submission, lecturerName, noReviewer }) => (
                <li key={submission.id} className={`${rowHoverClass} flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5`}>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium text-ink">{lecturerName}</p>
                    {noReviewer ? (
                      <p className="text-[13px] text-ink-muted">รอบนี้ไม่มีผู้ตรวจ หัวหน้าสาขาตรวจแทน</p>
                    ) : null}
                  </div>
                  <StatusBadge status={submission.status} />
                  <Link
                    href={`/manage/submissions/${submission.id}`}
                    className={`${buttonClass} w-full whitespace-nowrap sm:w-auto`}
                  >
                    ตรวจใบนี้
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
