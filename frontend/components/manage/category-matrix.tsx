import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

import { formatNumber } from '@/lib/backend/labels';
import { categoryChanges, categoryColor, cutText, roundLabel } from '@/lib/round-summary';
import type { WorkRound } from '@/types/backend';

const whole = (value: number) => formatNumber(Math.round(value));

function Change({ diff }: { diff: number | undefined }) {
  if (diff === undefined || Math.round(diff) === 0) return null;
  const Icon = diff > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-0.5 text-ink-muted">
      <Icon aria-hidden size={12} strokeWidth={2} />
      <span className="sr-only">{diff > 0 ? 'เพิ่มขึ้น' : 'ลดลง'}</span>
      {whole(Math.abs(diff))}
    </span>
  );
}

/**
 * Category by round: each cell is the capped score, its share of the round, a bar against the
 * category cap, the change from the previous round with a sheet and the points cut by caps.
 * The category that gave the most points in a round is tinted in its colour. Rounds run left to
 * right like the chart above; the first column stays put while the table scrolls on a phone.
 */
export function CategoryMatrix({
  rounds,
  selectedId,
  category,
  hrefOf,
}: {
  /** Oldest first, the same rounds as the chart */
  rounds: WorkRound[];
  selectedId?: number;
  /** Only this category's row (the category filter) */
  category?: string;
  hrefOf: (roundId: number) => string;
}) {
  const sheets = rounds.filter((r) => r.submission !== null);
  if (sheets.length === 0) return null;

  const categories = new Map<string, { name: string; cap: number }>();
  for (const round of sheets) {
    for (const c of round.submission?.categories ?? []) {
      if (!categories.has(c.code)) categories.set(c.code, { name: c.name_th, cap: c.cap });
    }
  }
  const rows = [...categories]
    .filter(([code]) => !category || code === category)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));

  // The previous round with a sheet, per round, for the change in each cell
  const previousOf = new Map<number, WorkRound | undefined>();
  let last: WorkRound | undefined;
  for (const round of rounds) {
    previousOf.set(round.round_id, last);
    if (round.submission) last = round;
  }
  const changesOf = new Map(rounds.map((r) => [r.round_id, categoryChanges(r, previousOf.get(r.round_id))]));
  const topOf = new Map(
    sheets.map((r) => [
      r.round_id,
      [...(r.submission?.categories ?? [])].sort((a, b) => b.capped_score - a.capped_score)[0]?.code,
    ]),
  );

  return (
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
        <caption className="sr-only">คะแนนหลังตัดเพดานแต่ละหมวดในแต่ละรอบ</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 bg-surface py-2 pr-4 text-left text-xs font-medium text-ink-muted"
            >
              หมวด
            </th>
            {rounds.map((round) => {
              const selected = round.round_id === selectedId;
              return (
                <th key={round.round_id} scope="col" className="min-w-[7.5rem] px-1 py-2 text-left">
                  <a
                    href={hrefOf(round.round_id)}
                    aria-current={selected ? 'true' : undefined}
                    className={`block rounded-lg px-2 py-1 text-xs tabular-nums transition-colors ${
                      selected
                        ? 'bg-ink/[0.05] font-semibold text-ink'
                        : 'font-medium text-ink-muted hover:bg-ink/[0.03]'
                    }`}
                  >
                    {roundLabel(round)}
                  </a>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map(([code, info]) => (
            <tr key={code}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-t border-line-soft bg-surface py-2.5 pr-4 text-left align-top font-normal"
              >
                <span className="flex items-center gap-2 text-sm text-ink">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-sm"
                    style={{ background: categoryColor(code) }}
                  />
                  <span className="max-w-[10rem] truncate">{info.name}</span>
                </span>
                <span className="mt-0.5 block pl-[18px] text-[11px] text-ink-muted tabular-nums">
                  เพดาน {formatNumber(info.cap)}
                </span>
              </th>
              {rounds.map((round) => {
                const sheet = round.submission;
                const cell = sheet?.categories.find((c) => c.code === code);
                const sum = sheet ? sheet.categories.reduce((s, c) => s + c.capped_score, 0) : 0;
                const top = topOf.get(round.round_id) === code && (cell?.capped_score ?? 0) > 0;
                const lost = cell ? cell.raw_score - cell.capped_score : 0;
                const selected = round.round_id === selectedId;
                return (
                  <td
                    key={round.round_id}
                    className={`border-t border-line-soft px-1 py-1.5 align-top ${selected ? 'bg-ink/[0.02]' : ''}`}
                  >
                    {cell ? (
                      <div
                        className="rounded-lg px-2 py-1.5"
                        style={top ? { background: `${categoryColor(code)}17` } : undefined}
                        title={top ? 'หมวดที่ได้คะแนนมากที่สุดในรอบนี้' : undefined}
                      >
                        <p className="flex items-baseline justify-between gap-2 tabular-nums">
                          <span className={`text-ink ${top ? 'font-semibold' : ''}`}>{whole(cell.capped_score)}</span>
                          {sum > 0 && cell.capped_score > 0 ? (
                            <span className="text-[11px] text-ink-muted">
                              {Math.round((cell.capped_score / sum) * 100)}%
                            </span>
                          ) : null}
                        </p>
                        <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-ink/[0.06]">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${cell.cap > 0 ? Math.min(cell.capped_score / cell.cap, 1) * 100 : 0}%`,
                              background: categoryColor(code),
                            }}
                          />
                        </span>
                        {lost > 0 ? (
                          <p
                            className="mt-1 text-[11px] leading-snug text-amber-800 tabular-nums"
                            title={cell.cuts.map(cutText).join('\n')}
                          >
                            ทำได้ {whole(cell.raw_score)} · ตัด {whole(lost)}
                          </p>
                        ) : null}
                        <p className="mt-0.5 text-[11px] tabular-nums">
                          <Change diff={changesOf.get(round.round_id)?.get(code)} />
                        </p>
                      </div>
                    ) : (
                      <p className="px-2 py-1.5 text-ink-muted">–</p>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
          {!category ? (
            <tr>
              <th
                scope="row"
                className="sticky left-0 z-10 border-t border-line bg-surface py-2.5 pr-4 text-left text-sm font-semibold text-ink"
              >
                รวมหลังตัดเพดาน
              </th>
              {rounds.map((round) => {
                const sheet = round.submission;
                const previous = previousOf.get(round.round_id)?.submission;
                return (
                  <td key={round.round_id} className="border-t border-line px-1 py-2.5 align-top">
                    {sheet ? (
                      <p className="flex items-baseline justify-between gap-2 px-2 tabular-nums">
                        <span
                          className={`font-semibold ${sheet.capped_total >= round.min_required ? 'text-ink' : 'text-brand'}`}
                        >
                          {whole(sheet.capped_total)}
                        </span>
                        <span className="text-[11px]">
                          <Change diff={previous ? sheet.capped_total - previous.capped_total : undefined} />
                        </span>
                      </p>
                    ) : (
                      <p className="px-2 text-ink-muted">–</p>
                    )}
                  </td>
                );
              })}
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

/** How to read one cell of the table, drawn as a sample cell with each part named */
export function CategoryMatrixKey() {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-surface-alt px-4 py-3 text-xs text-ink-muted">
      <div aria-hidden className="w-40 shrink-0 rounded-lg bg-surface px-2 py-1.5 ring-1 ring-line">
        <p className="flex items-baseline justify-between gap-2 tabular-nums">
          <span className="text-sm text-ink">333</span>
          <span className="text-[11px]">24%</span>
        </p>
        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink/[0.06]">
          <span className="block h-full w-[37%] rounded-full bg-ink/60" />
        </span>
        <p className="mt-1 text-[11px] text-amber-800 tabular-nums">ทำได้ 1,153 · ตัด 820</p>
        <p className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] tabular-nums">
          <ArrowUpRight size={12} strokeWidth={2} />
          133
        </p>
      </div>
      <dl className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-2">
        <div className="flex gap-1.5">
          <dt className="font-semibold text-ink tabular-nums">333</dt>
          <dd>คะแนนที่นับจริงของหมวดในรอบนั้น</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="font-semibold text-ink tabular-nums">24%</dt>
          <dd>สัดส่วนของหมวดนี้ในคะแนนทั้งรอบ</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="font-semibold text-ink">แถบ</dt>
          <dd>คะแนนที่นับ เทียบเพดานของหมวด</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="inline-flex items-center font-semibold text-ink tabular-nums">
            <ArrowUpRight aria-hidden size={12} strokeWidth={2} />
            133
          </dt>
          <dd>เพิ่มหรือลดจากรอบก่อน</dd>
        </div>
        <div className="flex gap-1.5 sm:col-span-2">
          <dt className="font-semibold text-amber-800">ทำได้ 1,153 · ตัด 820</dt>
          <dd>
            ทำได้ทั้งหมดเท่าไร และถูกตัดไปเท่าไรเพราะเกินเพดานของหมวดหรือของข้อในหมวด ตัวเลขใหญ่ (333) คือส่วนที่นับ
            ชี้ที่บรรทัดนี้เพื่อดูว่าเกินที่ข้อไหน
          </dd>
        </div>
        <div className="flex items-center gap-1.5 sm:col-span-2">
          <dt aria-hidden className="size-3 rounded bg-[#3c6e8f]/15 ring-1 ring-[#3c6e8f]/30" />
          <dd>ช่องที่มีสีอ่อน คือหมวดที่ได้คะแนนมากที่สุดของรอบนั้น</dd>
        </div>
      </dl>
    </div>
  );
}
