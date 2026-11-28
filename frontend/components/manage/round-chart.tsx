import { SUBMISSION_STATUS_LABEL, formatNumber } from '@/lib/backend/labels';
import { categoryColor, isFinal, roundLabel } from '@/lib/round-summary';
import type { WorkRound } from '@/types/backend';

/** A round's height on the chart: the capped total, or one category's capped score */
function valueOf(round: WorkRound, category?: string): number | undefined {
  const sheet = round.submission;
  if (!sheet) return undefined;
  if (!category) return sheet.capped_total;
  return sheet.categories.find((c) => c.code === category)?.capped_score ?? 0;
}

/** The line a round is measured against: its minimum, or the filtered category's cap */
function lineOf(round: WorkRound, category?: string): number | undefined {
  if (!category) return round.min_required;
  return round.submission?.categories.find((c) => c.code === category)?.cap;
}

function niceCeil(value: number): number {
  if (value <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(value)) / 2;
  return Math.ceil(value / step) * step;
}

const whole = (value: number) => Math.round(value).toLocaleString('th-TH');

/**
 * One stacked bar per round (capped score per category), the round's minimum as a dashed tick,
 * a faded bar for a sheet that can still change and a dashed placeholder for a round with no
 * sheet. Each column links to that round. Under it, teaching credits per round against their
 * minimum, on the same columns. Plain HTML, so its text keeps its size at every width.
 */
export function RoundChart({
  rounds,
  selectedId,
  category,
  hrefOf,
}: {
  rounds: WorkRound[];
  selectedId?: number;
  /** Draw only this category (the category filter) */
  category?: string;
  hrefOf: (roundId: number) => string;
}) {
  const max = niceCeil(
    Math.max(...rounds.flatMap((r) => [valueOf(r, category) ?? 0, lineOf(r, category) ?? 0])) * 1.08,
  );
  const pct = (value: number) => (Math.min(value, max) / max) * 100;
  const columns = {
    gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))`,
  };

  return (
    <div className="mx-auto w-full" style={{ maxWidth: `${Math.max(rounds.length, 3) * 128}px` }}>
      <ul className="grid" style={columns} aria-label="คะแนนหลังตัดเพดานรายรอบ">
        {rounds.map((round, index) => {
          const sheet = round.submission;
          const value = valueOf(round, category);
          const line = lineOf(round, category);
          const selected = round.round_id === selectedId;
          const changing = !!sheet && !isFinal(sheet.status);
          const segments = sheet
            ? sheet.categories.filter((c) => (category ? c.code === category : true) && c.capped_score > 0)
            : [];
          const height = value === undefined ? 0 : pct(value);
          const label = sheet
            ? `${round.name_th}: ${whole(value ?? 0)} คะแนน${
                line !== undefined ? (category ? ` เพดาน ${whole(line)}` : ` เกณฑ์ ${whole(line)}`) : ''
              } ${SUBMISSION_STATUS_LABEL[sheet.status]}`
            : `${round.name_th}: ${round.is_open ? 'ยังไม่ได้เริ่มใบ' : 'ไม่ได้ยื่นใบ'}`;

          return (
            <li key={round.round_id} className="min-w-0">
              <a
                href={hrefOf(round.round_id)}
                aria-label={label}
                aria-current={selected ? 'true' : undefined}
                className={`group relative flex flex-col items-center rounded-xl pt-2 pb-2 transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-brand ${
                  selected ? 'bg-brand-soft' : 'hover:bg-line-soft'
                }`}
              >
                <div aria-hidden className="relative h-44 w-full sm:h-60">
                  {/* grid lines at half and full scale */}
                  <span className="absolute inset-x-0 border-t border-line-soft" style={{ bottom: '50%' }} />
                  <span className="absolute inset-x-0 top-0 border-t border-line-soft" />
                  <span className="absolute inset-x-0 bottom-0 border-t border-line" />

                  {sheet ? (
                    <div
                      className={`round-bar absolute bottom-0 left-1/2 flex w-[46%] max-w-12 -translate-x-1/2 flex-col-reverse gap-px overflow-hidden rounded-t-md ${
                        changing ? 'outline-1 outline-offset-0 outline-ink-muted outline-dashed' : ''
                      }`}
                      style={{
                        height: `${height}%`,
                        animationDelay: `${index * 50}ms`,
                      }}
                    >
                      {segments.map((segment) => (
                        <span
                          key={segment.code}
                          className="block w-full shrink-0"
                          style={{
                            height: `${value ? (segment.capped_score / value) * 100 : 0}%`,
                            background: categoryColor(segment.code),
                            opacity: changing ? 0.42 : 1,
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="absolute bottom-0 left-1/2 h-7 w-[42%] max-w-11 -translate-x-1/2 rounded-t-[3px] border-[1.5px] border-b-0 border-dashed border-line" />
                  )}

                  {line !== undefined ? (
                    <span
                      className="absolute left-[14%] right-[14%] border-t-[1.5px] border-dashed border-ink"
                      style={{ bottom: `${pct(line)}%` }}
                    />
                  ) : null}

                  {sheet && segments.length > 0 ? (
                    <span
                      className={`pointer-events-none absolute z-10 hidden w-48 translate-y-1 rounded-xl border border-line bg-surface p-3 text-left opacity-0 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.25)] transition-[opacity,transform] duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 sm:block ${
                        index === 0 ? 'left-1' : index === rounds.length - 1 ? 'right-1' : 'left-1/2 -ml-24'
                      }`}
                      style={{
                        bottom: `calc(${Math.min(Math.max(height, line !== undefined ? pct(line) : 0), 70)}% + 30px)`,
                      }}
                    >
                      <span className="block text-xs font-semibold text-ink">{round.name_th}</span>
                      <span className="mt-2 block space-y-1">
                        {segments.map((segment) => (
                          <span key={segment.code} className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex min-w-0 items-center gap-1.5 text-ink-muted">
                              <span
                                className="size-2 shrink-0 rounded-sm"
                                style={{
                                  background: categoryColor(segment.code),
                                }}
                              />
                              <span className="truncate">{segment.name_th}</span>
                            </span>
                            <span className="font-semibold text-ink tabular-nums">{whole(segment.capped_score)}</span>
                          </span>
                        ))}
                      </span>
                      <span className="mt-2 flex justify-between border-t border-line-soft pt-2 text-xs">
                        <span className="text-ink-muted">รวม{category ? 'หมวดนี้' : ''}</span>
                        <span className="font-semibold text-ink tabular-nums">{whole(value ?? 0)}</span>
                      </span>
                    </span>
                  ) : null}

                  <span
                    className={`absolute inset-x-0 text-center text-xs tabular-nums sm:text-[13px] ${
                      sheet ? 'font-semibold text-ink' : 'text-ink-muted'
                    }`}
                    style={{
                      bottom: `calc(${sheet ? Math.max(height, line !== undefined ? pct(line) : 0) : 0}% + ${sheet ? 6 : 34}px)`,
                    }}
                  >
                    {sheet ? whole(value ?? 0) : round.is_open ? 'ยังไม่เริ่ม' : 'ไม่ได้ยื่น'}
                  </span>
                </div>
                <span
                  className={`mt-2 text-xs tabular-nums sm:text-[13px] ${selected ? 'font-semibold text-brand' : 'text-ink'}`}
                >
                  {roundLabel(round)}
                </span>
                <span className="h-4 truncate px-1 text-[11px] leading-4 text-ink-muted">
                  {sheet ? SUBMISSION_STATUS_LABEL[sheet.status] : ''}
                </span>
              </a>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 border-t border-line-soft pt-3">
        <p className="mb-2 text-xs text-ink-muted">หน่วยกิตสอนต่อรอบ เทียบเกณฑ์ขั้นต่ำ</p>
        <ul className="grid" style={columns}>
          {rounds.map((round) => {
            const sheet = round.submission;
            const met = !!sheet && sheet.teaching_credits >= round.min_teaching_credits;
            const share = sheet ? Math.min(sheet.teaching_credits / (round.min_teaching_credits || 1), 1) : 0;
            return (
              <li key={round.round_id} className="flex min-w-0 flex-col items-center gap-1 px-2">
                <span className="h-1.5 w-full max-w-14 overflow-hidden rounded-full bg-line-soft">
                  <span
                    className={`block h-full rounded-full ${met ? 'bg-emerald-600' : 'bg-amber-500'}`}
                    style={{ width: `${share * 100}%` }}
                  />
                </span>
                <span
                  className={`text-xs tabular-nums ${sheet ? (met ? 'text-emerald-800' : 'text-amber-800') : 'text-ink-muted'}`}
                >
                  {sheet ? `${formatNumber(sheet.teaching_credits)}/${formatNumber(round.min_teaching_credits)}` : '–'}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** What the colours, the dashed tick and a faded bar mean */
export function RoundChartLegend({
  categories,
  category,
}: {
  categories: { code: string; name: string }[];
  category?: string;
}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-muted">
      {categories
        .filter((c) => !category || c.code === category)
        .map((c) => (
          <li key={c.code} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm" style={{ background: categoryColor(c.code) }} />
            {c.name}
          </li>
        ))}
      <li className="inline-flex items-center gap-1.5">
        <svg aria-hidden width="20" height="6" className="overflow-visible">
          <line x1="0" x2="20" y1="3" y2="3" className="stroke-ink" strokeWidth={1.5} strokeDasharray="5 3" />
        </svg>
        {category ? 'เพดานของหมวด' : 'เกณฑ์ขั้นต่ำของรอบ'}
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-sm border border-dashed border-ink-muted bg-ink/20" />
        ยังเปลี่ยนได้ (ยังไม่อนุมัติ)
      </li>
    </ul>
  );
}
