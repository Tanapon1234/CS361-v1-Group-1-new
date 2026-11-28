import { formatNumber } from '@/lib/backend/labels';
import { categoryColor } from '@/lib/round-summary';
import type { WorkRoundCategory } from '@/types/backend';

const SIZE = 184;
const STROKE = 16;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;
const GAP = 3;

/**
 * The capped total as a ring that fills toward the round's minimum: one arc per category, in
 * the category's colour, so the ring shows both how far along the sheet is and where the points
 * came from. A full ring means the minimum is met; past it the arcs share the whole ring.
 * The arcs are revealed by a cover that sweeps away once on load.
 */
export function ScoreRing({
  categories,
  total,
  min,
  coverClassName,
}: {
  categories: WorkRoundCategory[];
  total: number;
  min: number;
  /** Text colour of the panel behind the ring, so the sweeping cover matches it */
  coverClassName: string;
}) {
  const scale = Math.max(total, min, 1);
  const parts = categories.filter((c) => c.capped_score > 0);
  // capped categories can add up past the overall cap; share the total in their proportions
  const sum = parts.reduce((s, c) => s + c.capped_score, 0) || 1;
  const lengths = parts.map((category) => ((category.capped_score / sum) * total * C) / scale);
  const arcs = parts.map((category, index) => ({
    code: category.code,
    start: lengths.slice(0, index).reduce((a, b) => a + b, 0),
    length: Math.max(lengths[index] - (parts.length > 1 ? GAP : 0), 0.5),
  }));
  const met = total >= min;

  return (
    <div className="relative grid size-[184px] shrink-0 place-items-center">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" strokeWidth={STROKE} className="stroke-ink/[0.07]" />
        {arcs.map((arc) => (
          <circle
            key={arc.code}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            strokeWidth={STROKE}
            stroke={categoryColor(arc.code)}
            strokeDasharray={`${arc.length} ${C}`}
            strokeDashoffset={-arc.start}
          />
        ))}
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={R}
          fill="none"
          strokeWidth={STROKE + 2}
          stroke="currentColor"
          strokeDasharray={`${C} ${C}`}
          className={`score-ring-cover ${coverClassName}`}
          style={{ ['--ring' as string]: `${C}px` }}
        />
      </svg>
      {/* where the minimum sits: the top of the ring */}
      <span
        aria-hidden
        className={`absolute top-0 left-1/2 h-[22px] w-[3px] -translate-x-1/2 -translate-y-[3px] rounded-full ${
          met ? 'bg-emerald-700' : 'bg-ink'
        }`}
      />
      <div className="text-center">
        <p
          className={`leading-none font-semibold tracking-tight text-ink tabular-nums ${
            Math.round(total) >= 1000 ? 'text-[32px]' : 'text-4xl'
          }`}
        >
          {formatNumber(Math.round(total))}
        </p>
        <p className="mt-1.5 text-xs text-ink-muted tabular-nums">จากเกณฑ์ {formatNumber(min)} คะแนน</p>
      </div>
    </div>
  );
}

/**
 * Teaching credits as slots: one per credit of the minimum, filled for credits earned (partly
 * for a fraction), extra ones in green past the minimum.
 */
export function CreditSlots({ credits, min }: { credits: number; min: number }) {
  const slots = Math.min(Math.max(Math.ceil(min), Math.ceil(credits)), 12);
  const met = credits >= min;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-ink">หน่วยกิตสอน</p>
        <p className="text-sm tabular-nums">
          <span className="font-semibold text-ink">{formatNumber(credits)}</span>
          <span className="text-ink-muted"> / {formatNumber(min)}</span>
        </p>
      </div>
      <ol className="mt-2 flex gap-1" aria-label={`หน่วยกิตสอน ${formatNumber(credits)} จาก ${formatNumber(min)}`}>
        {Array.from({ length: slots }, (_, index) => {
          const fill = Math.max(0, Math.min(credits - index, 1));
          const extra = index >= min;
          return (
            <li
              key={index}
              aria-hidden
              className={`credit-slot h-2.5 flex-1 overflow-hidden rounded-[3px] ${
                extra ? 'bg-emerald-100' : 'bg-ink/[0.07]'
              }`}
              style={{ animationDelay: `${120 + index * 40}ms` }}
            >
              <span
                className={`block h-full ${met ? 'bg-emerald-600' : 'bg-amber-500'}`}
                style={{ width: `${fill * 100}%` }}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
