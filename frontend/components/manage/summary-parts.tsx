import { formatNumber } from '@/lib/backend/labels';

const SIZE = 168;
const STROKE = 12;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/**
 * The capped total as a ring toward the round's minimum: the part earned in ink, the part still
 * missing as a dashed red arc (red only ever means "short of the minimum" on this page), and a
 * full ink ring once the minimum is met. The earned arc draws once on load.
 */
export function ScoreRing({ total, min }: { total: number; min: number }) {
  const share = min > 0 ? Math.min(total / min, 1) : 1;
  const earned = share * C;
  const met = total >= min;

  return (
    <div className="relative grid size-[168px] shrink-0 place-items-center">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" strokeWidth={STROKE} className="stroke-ink/[0.06]" />
        {!met ? (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            strokeWidth={2}
            strokeDasharray="4 5"
            className="stroke-brand"
            style={{ strokeDashoffset: -earned }}
          />
        ) : null}
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={R}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap={met ? 'butt' : 'round'}
          className="score-ring-arc stroke-ink"
          strokeDasharray={`${earned} ${C}`}
          style={{ ['--arc' as string]: `${earned}px`, ['--ring' as string]: `${C}px` }}
        />
      </svg>
      <div className="text-center">
        <p
          className={`leading-none font-semibold tracking-tight text-ink tabular-nums ${
            Math.round(total) >= 1000 ? 'text-3xl' : 'text-4xl'
          }`}
        >
          {formatNumber(Math.round(total))}
        </p>
        <p className="mt-1.5 text-xs text-ink-muted tabular-nums">จากเกณฑ์ {formatNumber(min)}</p>
      </div>
    </div>
  );
}

/**
 * Teaching credits as slots, one per credit of the minimum: earned ones in ink (partly for a
 * fraction), missing ones as empty slots with a red edge, extra ones past the minimum in ink too.
 */
export function CreditSlots({ credits, min }: { credits: number; min: number }) {
  const slots = Math.min(Math.max(Math.ceil(min), Math.ceil(credits)), 12);
  return (
    <ol className="flex gap-1" aria-label={`หน่วยกิตสอน ${formatNumber(credits)} จาก ${formatNumber(min)}`}>
      {Array.from({ length: slots }, (_, index) => {
        const fill = Math.max(0, Math.min(credits - index, 1));
        return (
          <li
            key={index}
            aria-hidden
            className={`credit-slot h-2 flex-1 overflow-hidden rounded-[3px] ${
              fill < 1 && index < min ? 'bg-brand/[0.06] ring-1 ring-brand/30 ring-inset' : 'bg-ink/[0.06]'
            }`}
            style={{ animationDelay: `${120 + index * 40}ms` }}
          >
            <span className="block h-full bg-ink" style={{ width: `${fill * 100}%` }} />
          </li>
        );
      })}
    </ol>
  );
}
