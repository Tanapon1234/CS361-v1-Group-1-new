import { WEEKDAYS, timeOf, type Timetable as Week } from '@/lib/timetable';

/**
 * A week of classes: days down, time across, one bar per slot in its course's colour.
 * Every bar links to its course card below. Plain HTML so the labels stay readable on a phone.
 */
export function Timetable({ week, empty }: { week: Week; empty?: string }) {
  const span = week.end - week.start;
  const at = (minutes: number) => `${((minutes - week.start) / span) * 100}%`;
  return (
    <div className="rounded-xl border border-line bg-surface px-2 pt-3 pb-1 sm:px-4 sm:pt-4">
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] sm:grid-cols-[4.5rem_minmax(0,1fr)]">
        <span aria-hidden />
        <div aria-hidden className="relative h-5 text-[11px] text-ink-muted tabular-nums sm:text-xs">
          {week.ticks.map((tick, index) => (
            <span
              key={tick}
              style={{ left: at(tick) }}
              className={`absolute top-0 ${
                index === 0 ? '' : index === week.ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'
              } ${index % 2 === 1 && index !== week.ticks.length - 1 ? 'hidden sm:inline' : ''}`}
            >
              {timeOf(tick)}
            </span>
          ))}
        </div>

        {week.rows.map((row) => (
          <div key={row.day} className="contents">
            <div className="flex h-12 items-center border-t border-line-soft text-xs font-medium text-ink-muted sm:text-sm">
              <span className="sm:hidden">{WEEKDAYS[row.day].short}</span>
              <span className="hidden sm:inline">{WEEKDAYS[row.day].long}</span>
            </div>
            <div className="relative h-12 border-t border-line-soft">
              {week.ticks.map((tick) => (
                <span
                  key={tick}
                  aria-hidden
                  style={{ left: at(tick) }}
                  className="absolute inset-y-0 w-px bg-line-soft"
                />
              ))}
              {row.blocks.map((block) => (
                <a
                  key={`${block.offering.id}-${block.slot.start}-${block.lane}`}
                  href={`#course-${block.offering.id}`}
                  title={`${block.offering.course_code} ${WEEKDAYS[row.day].long} ${block.slot.start}–${block.slot.end}${
                    block.slot.room ? ` ห้อง ${block.slot.room}` : ''
                  }`}
                  style={{
                    left: `calc(${block.left * 100}% + 1px)`,
                    width: `calc(${block.width * 100}% - 2px)`,
                    top: `calc(${(block.lane / block.lanes) * 100}% + 6px)`,
                    height: `calc(${100 / block.lanes}% - 12px / ${block.lanes} - ${block.lanes > 1 ? 2 : 0}px)`,
                    backgroundColor: block.colour,
                  }}
                  className="timetable-bar absolute flex min-w-0 items-center overflow-hidden rounded-md px-1.5 text-[11px] leading-none font-semibold text-white transition-[filter] duration-150 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:text-xs"
                >
                  <span className="truncate">{block.offering.course_code}</span>
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
      {empty ? <p className="border-t border-line-soft py-3 text-center text-xs text-ink-muted">{empty}</p> : null}
    </div>
  );
}
