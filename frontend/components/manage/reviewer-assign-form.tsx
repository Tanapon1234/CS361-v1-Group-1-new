'use client';

import { Check } from 'lucide-react';
import { startTransition, useCallback, useMemo, useState } from 'react';

import { ActionForm, type ActionState, type FormAction } from '@/components/manage/action-form';
import { inputClass } from '@/components/manage/ui';

export interface PickLecturer {
  id: string;
  name: string;
  email: string | null;
}

function matches(lecturer: PickLecturer, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || lecturer.name.toLowerCase().includes(q) || (lecturer.email ?? '').toLowerCase().includes(q);
}

const byName = (a: PickLecturer, b: PickLecturer) => a.name.localeCompare(b.name, 'th');

/** Whole row is the tap target (44px), the mark sits in one column */
const ROW =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors duration-150 hover:bg-surface-alt has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand';
const PICKED = 'bg-surface-alt ring-1 ring-inset ring-line';
const LIST = 'max-h-64 space-y-0.5 overflow-y-auto';

/** The tick of a row: a box for many, a ring for one; the real input stays for keyboards and forms */
function Mark({ on, round }: { on: boolean; round?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-5 shrink-0 items-center justify-center border transition-colors duration-150 ${
        round ? 'rounded-full' : 'rounded-md'
      } ${on ? 'border-ink bg-ink text-surface' : 'border-line bg-surface'}`}
    >
      {on ? <Check size={14} strokeWidth={2} /> : null}
    </span>
  );
}

/**
 * Assign one reviewer to several lecturers in the round the page shows. Each lecturer says who
 * already checks them, and those with nobody come first, so the head fills the gaps.
 */
export function ReviewerAssignForm({
  lecturers,
  roundId,
  reviewersOf,
  action,
}: {
  lecturers: PickLecturer[];
  roundId: number;
  /** lecturer id -> who reviews them in this round */
  reviewersOf: Record<string, { id: string; name: string }[]>;
  action: FormAction;
}) {
  const [reviewerId, setReviewerId] = useState<string | null>(null);
  const [reviewees, setReviewees] = useState<Set<string>>(new Set());
  const [reviewerQuery, setReviewerQuery] = useState('');
  const [revieweeQuery, setRevieweeQuery] = useState('');

  const reviewerChoices = useMemo(
    () => lecturers.filter((l) => matches(l, reviewerQuery)).toSorted(byName),
    [lecturers, reviewerQuery]
  );
  // Never the reviewer themselves; nobody-yet first, then the rest by name
  const revieweeChoices = useMemo(
    () =>
      lecturers
        .filter((l) => l.id !== reviewerId && matches(l, revieweeQuery))
        .toSorted((a, b) => Number(!!reviewersOf[a.id]) - Number(!!reviewersOf[b.id]) || byName(a, b)),
    [lecturers, reviewerId, revieweeQuery, reviewersOf]
  );
  const takenBy = (id: string) => reviewersOf[id]?.some((r) => r.id === reviewerId) ?? false;
  const uncovered = revieweeChoices.filter((l) => !reviewersOf[l.id]);

  function chooseReviewer(id: string) {
    setReviewerId(id);
    // Drop them, and anyone they already check, from the ticks
    setReviewees((current) => {
      const next = new Set(current);
      next.delete(id);
      for (const pick of current) if (reviewersOf[pick]?.some((r) => r.id === id)) next.delete(pick);
      return next;
    });
  }

  function toggle(id: string) {
    setReviewees((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const submit = useCallback<FormAction>(
    async (previous, data) => {
      const result: ActionState = await action(previous, data);
      if (result?.ok) startTransition(() => setReviewees(new Set()));
      return result;
    },
    [action]
  );

  const count = reviewees.size;
  const reviewer = lecturers.find((l) => l.id === reviewerId);

  return (
    <ActionForm
      action={submit}
      submitLabel={count > 0 ? `มอบหมาย ${count} คน` : 'มอบหมาย'}
      submitDisabled={reviewerId === null || count === 0}
      large
      className="mt-4 space-y-6 [&_[data-submit-row]>button]:w-full"
    >
      <input type="hidden" name="round_id" value={roundId} />
      {reviewerId !== null ? <input type="hidden" name="reviewer_id" value={reviewerId} /> : null}
      {[...reviewees].map((id) => (
        <input key={id} type="hidden" name="reviewee_id" value={id} />
      ))}

      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm font-medium text-ink">ผู้ตรวจ</legend>
        <input
          type="search"
          value={reviewerQuery}
          onChange={(event) => setReviewerQuery(event.target.value)}
          placeholder="ค้นหาชื่อหรืออีเมล"
          aria-label="ค้นหาผู้ตรวจ"
          className={inputClass}
        />
        <div role="radiogroup" aria-label="ผู้ตรวจ" className={`${LIST} max-h-52`}>
          {reviewerChoices.length === 0 ? (
            <p className="px-2 py-3 text-sm text-ink-muted">ไม่พบอาจารย์</p>
          ) : (
            reviewerChoices.map((lecturer) => {
              const on = reviewerId === lecturer.id;
              return (
                <label key={lecturer.id} className={`${ROW} ${on ? PICKED : ''}`}>
                  <input
                    type="radio"
                    name="reviewer_pick"
                    checked={on}
                    onChange={() => chooseReviewer(lecturer.id)}
                    className="sr-only"
                  />
                  <Mark on={on} round />
                  <span className={`min-w-0 truncate ${on ? 'font-medium text-ink' : 'text-ink'}`}>{lecturer.name}</span>
                </label>
              );
            })
          )}
        </div>
      </fieldset>

      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm font-medium text-ink">อาจารย์ที่ต้องตรวจ</legend>
        {!reviewer ? (
          <p className="text-sm text-ink-muted">เลือกผู้ตรวจก่อน</p>
        ) : (
          <>
            <input
              type="search"
              value={revieweeQuery}
              onChange={(event) => setRevieweeQuery(event.target.value)}
              placeholder="ค้นหาชื่อหรืออีเมล"
              aria-label="ค้นหาอาจารย์ที่ต้องตรวจ"
              className={inputClass}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
              <p aria-live="polite" className="tabular-nums text-ink-muted">
                เลือก {count} คน
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={uncovered.length === 0}
                  onClick={() => setReviewees((current) => new Set([...current, ...uncovered.map((l) => l.id)]))}
                  className="font-medium text-ink underline-offset-4 hover:underline disabled:text-ink-muted disabled:no-underline"
                >
                  เลือกคนที่ยังไม่มีผู้ตรวจ ({uncovered.length})
                </button>
                <button
                  type="button"
                  disabled={count === 0}
                  onClick={() => setReviewees(new Set())}
                  className="font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline disabled:opacity-50 disabled:hover:no-underline"
                >
                  ล้าง
                </button>
              </div>
            </div>
            <div className={`${LIST} max-h-80`}>
              {revieweeChoices.length === 0 ? (
                <p className="px-2 py-3 text-sm text-ink-muted">ไม่พบอาจารย์</p>
              ) : (
                revieweeChoices.map((lecturer) => {
                  const already = takenBy(lecturer.id);
                  const on = reviewees.has(lecturer.id);
                  const others = reviewersOf[lecturer.id] ?? [];
                  return (
                    <label
                      key={lecturer.id}
                      className={`${ROW} ${on ? PICKED : ''} ${already ? 'cursor-default opacity-60 hover:bg-transparent' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={on || already}
                        disabled={already}
                        onChange={() => toggle(lecturer.id)}
                        className="sr-only"
                      />
                      <Mark on={on || already} />
                      <span className="min-w-0">
                        <span className="block truncate text-ink">{lecturer.name}</span>
                        <span className={`block truncate text-xs ${others.length ? 'text-ink-muted' : 'text-brand'}`}>
                          {already
                            ? 'ผู้ตรวจคนนี้ตรวจอยู่แล้ว'
                            : others.length
                              ? `ตรวจโดย ${others.map((r) => r.name).join(', ')}`
                              : 'ยังไม่มีผู้ตรวจ'}
                        </span>
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </>
        )}
      </fieldset>
    </ActionForm>
  );
}
