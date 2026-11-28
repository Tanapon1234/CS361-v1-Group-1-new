import type { ReactNode } from 'react';

import { NextTaskPanel, pickNextTask, taskForRound } from '@/components/manage/next-task';
import type { RoundWithState } from '@/components/manage/next-task';
import { RoundCarousel, RoundFocusProvider } from '@/components/manage/round-focus';
import { RoundSheetList } from '@/components/manage/round-sheet-list';
import { Section } from '@/components/manage/ui';
import type { Submission } from '@/types/backend';

/**
 * A lecturer's rounds twice over: on top one panel per round as slides, starting at the round
 * to act on; below, every round as a row. The row of the round on the panel is marked, and a
 * row's name slides the panel to it. Rounds already closed appear only when I have a sheet.
 */
export function RoundOverview({
  rounds,
  mine,
  mayCreate,
  title,
  actions,
}: {
  rounds: RoundWithState[];
  mine: Submission[];
  mayCreate: boolean;
  title: ReactNode;
  actions?: ReactNode;
}) {
  const visible = rounds.filter(
    ({ round, state }) => state !== 'closed' || mine.some((s) => s.round_id === round.id),
  );
  const lead = pickNextTask(rounds, mine);
  const slides = visible.map((entry) => ({
    roundId: entry.round.id,
    label: entry.round.semester ? `${entry.round.academic_year}/${entry.round.semester}` : `${entry.round.academic_year}`,
    lead: lead?.entry.round.id === entry.round.id && lead.kind !== 'waiting',
    node: (
      <NextTaskPanel
        task={taskForRound(entry, mine, lead)}
        lead={lead?.entry.round.id === entry.round.id}
        mayCreate={mayCreate}
      />
    ),
  }));

  return (
    <RoundFocusProvider initial={lead?.entry.round.id ?? visible[0]?.round.id ?? null}>
      <RoundCarousel slides={slides} />
      <Section title={title} actions={actions}>
        <RoundSheetList rounds={visible} mine={mine} mayCreate={mayCreate} />
      </Section>
    </RoundFocusProvider>
  );
}
