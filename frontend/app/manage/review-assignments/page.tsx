import type { Metadata } from 'next';
import { X } from 'lucide-react';

import { createReviewerAssignments, deleteReviewerAssignment } from '@/app/manage/actions/review';
import { ActionForm } from '@/components/manage/action-form';
import { ReviewerAssignForm } from '@/components/manage/reviewer-assign-form';
import { roundStatusHint } from '@/components/manage/round-status';
import { EmptyNote, Notice, PageHeader, Tabs, intParam, withQuery } from '@/components/manage/ui';
import { isExecutive } from '@/lib/auth/permissions';
import { listLecturers, listReviewerAssignments, listRoundsWithState, MAX_PAGE, settle } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { formatDateTime } from '@/lib/backend/labels';
import type { ReviewerAssignment } from '@/types/backend';

export const metadata: Metadata = { title: 'มอบหมายผู้ตรวจ' };

const PATH = '/manage/review-assignments';

/** One card per reviewer, by name, with the lecturers they check */
function byReviewer(assignments: ReviewerAssignment[]) {
  const reviewers = new Map<string, { id: string; name: string; rows: ReviewerAssignment[] }>();
  for (const assignment of assignments) {
    const reviewer = reviewers.get(assignment.reviewer_id) ?? {
      id: assignment.reviewer_id,
      name: assignment.reviewer_name_th,
      rows: [],
    };
    reviewer.rows.push(assignment);
    reviewers.set(assignment.reviewer_id, reviewer);
  }
  return [...reviewers.values()]
    .map((reviewer) => ({
      ...reviewer,
      rows: reviewer.rows.toSorted((a, b) => a.reviewee_name_th.localeCompare(b.reviewee_name_th, 'th')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export default async function ReviewAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await getCurrentUser();
  if (!isExecutive(me)) {
    return (
      <div className="space-y-6">
        <PageHeader title="มอบหมายผู้ตรวจ" />
        <Notice tone="error">หน้านี้สำหรับหัวหน้าสาขาเท่านั้น</Notice>
      </div>
    );
  }

  const params = await searchParams;
  const [lecturers, rounds, assignments] = await Promise.all([
    listLecturers({ is_active: true, limit: MAX_PAGE }),
    listRoundsWithState(),
    settle(listReviewerAssignments()),
  ]);
  const all = assignments.data?.items ?? [];

  // Rounds that take assignments, plus any round that still has some (newest first, as the API sends them)
  const assigned = new Set(all.map((a) => a.round_id));
  const shown = rounds.filter(({ round, state }) => state === 'open' || assigned.has(round.id));
  const header = (
    <PageHeader
      title="มอบหมายผู้ตรวจ"
      description="อาจารย์ผู้ตรวจตรวจใบภาระงานของอาจารย์ที่ได้รับมอบหมายก่อนส่งถึงหัวหน้าสาขา การมอบหมายมีผลจนกว่ารอบจะปิดหรือหมดเวลาส่ง"
    />
  );
  if (shown.length === 0) {
    return (
      <div className="space-y-6">
        {header}
        <Notice>
          {rounds.length === 0
            ? 'ยังไม่มีรอบประเมิน'
            : 'ไม่มีรอบประเมินที่เปิดรับอยู่ ต้องเปิดรอบ (หรือขยายกำหนดส่ง) ก่อนจึงจะมอบหมายผู้ตรวจได้'}
        </Notice>
      </div>
    );
  }

  const asked = intParam(params.round_id);
  const selected = shown.find(({ round }) => round.id === asked) ?? shown[0];
  const { round, state } = selected;
  const inRound = all.filter((a) => a.round_id === round.id);
  const reviewers = byReviewer(inRound);

  // Who checks each lecturer in this round (a lecturer may have more than one reviewer)
  const reviewersOf: Record<string, { id: string; name: string }[]> = {};
  for (const a of inRound) (reviewersOf[a.reviewee_id] ??= []).push({ id: a.reviewer_id, name: a.reviewer_name_th });
  const people = lecturers.items.map((l) => ({ id: l.lecturer_id, name: l.name_th, email: l.email }));
  const missing = people.filter((p) => !reviewersOf[p.id]).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const covered = people.length - missing.length;

  const tabs = shown.map(({ round: r }) => ({ href: withQuery(PATH, { round_id: r.id }), label: r.name_th }));

  return (
    <div className="space-y-6">
      {header}
      <Tabs items={tabs} current={withQuery(PATH, { round_id: round.id })} />

      <section aria-labelledby="coverage" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="coverage" className="text-sm text-ink-muted">
            <span className="text-2xl font-semibold tabular-nums text-ink">
              {covered}
              <span className="text-ink-muted"> / {people.length}</span>
            </span>{' '}
            คนมีผู้ตรวจแล้ว
          </h2>
          <p className="text-sm tabular-nums text-ink-muted">
            ผู้ตรวจ {reviewers.length} คน · {inRound.length} คู่ ·{' '}
            {round.submit_due_at ? `ส่งภายใน ${formatDateTime(round.submit_due_at)}` : 'ไม่กำหนดวันส่ง'}
          </p>
        </div>
        <div
          className="flex h-2 overflow-hidden rounded-full bg-line-soft"
          role="img"
          aria-label={`มีผู้ตรวจ ${covered} จาก ${people.length} คน`}
        >
          <div className="bg-ink-muted" style={{ width: `${people.length ? (covered / people.length) * 100 : 0}%` }} />
        </div>
        {missing.length > 0 ? (
          <p className="text-sm leading-6 text-ink-muted">
            <span className="font-medium text-brand">ยังไม่มีผู้ตรวจ {missing.length} คน</span>
            {' · '}
            {missing.map((p) => p.name).join(' · ')}
          </p>
        ) : (
          <p className="text-sm text-ink-muted">อาจารย์ทุกคนมีผู้ตรวจแล้ว</p>
        )}
      </section>

      <div className="grid items-start gap-8 border-t border-line pt-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="pairs" className="min-w-0 space-y-4">
          <h2 id="pairs" className="text-base font-semibold text-ink">
            ผู้ตรวจในรอบนี้
          </h2>
          {assignments.error ? (
            <Notice tone="error">{assignments.error}</Notice>
          ) : reviewers.length === 0 ? (
            <EmptyNote>ยังไม่มีการมอบหมายในรอบนี้</EmptyNote>
          ) : (
            <div className="grid items-start gap-4 sm:grid-cols-2">
              {reviewers.map((reviewer) => (
                <article key={reviewer.id} className="rounded-xl border border-line">
                  <header className="flex items-baseline justify-between gap-3 border-b border-line-soft px-4 py-3">
                    <h3 className="min-w-0 truncate font-semibold text-ink">{reviewer.name}</h3>
                    <span className="shrink-0 text-xs tabular-nums text-ink-muted">ตรวจ {reviewer.rows.length} คน</span>
                  </header>
                  <ul className="px-2 py-2">
                    {reviewer.rows.map((assignment) => (
                      <li
                        key={assignment.id}
                        className="flex min-h-10 items-center justify-between gap-2 rounded-lg pl-2 transition-colors duration-150 hover:bg-surface-alt"
                      >
                        <span className="min-w-0 truncate text-sm text-ink">{assignment.reviewee_name_th}</span>
                        <ActionForm
                          inline
                          action={deleteReviewerAssignment.bind(null, assignment.id)}
                          confirmText={`ยกเลิกการมอบหมาย ${assignment.reviewer_name_th} ตรวจ ${assignment.reviewee_name_th} (${assignment.round_name_th})?`}
                          buttonLabel={`ยกเลิก ${assignment.reviewee_name_th}`}
                          buttonClassName="flex size-9 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
                          submitLabel={<X aria-hidden size={16} strokeWidth={1.75} />}
                        />
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside aria-labelledby="assign" className="order-first rounded-xl border border-line p-5 lg:sticky lg:top-6 lg:order-none">
          <h2 id="assign" className="text-base font-semibold text-ink">
            มอบหมายเพิ่ม
          </h2>
          {state === 'open' ? (
            <ReviewerAssignForm
              key={round.id}
              action={createReviewerAssignments}
              roundId={round.id}
              lecturers={people}
              reviewersOf={reviewersOf}
            />
          ) : (
            <p className="mt-3 text-sm text-ink-muted">
              {roundStatusHint(state)} ยังยกเลิกคู่ที่มีอยู่ได้
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
