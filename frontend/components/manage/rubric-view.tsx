import Link from 'next/link';
import type { ComponentProps } from 'react';

import { itemRules } from '@/components/manage/rubric-summary';
import { POSITION_LABEL, UNIT_LABEL, formatNumber } from '@/lib/backend/labels';
import type { RubricFormCategory, RubricFormSection, RubricItem } from '@/types/backend';

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * What an item is worth in points, the way a lecturer reads it: "200" per "3 หน่วยกิต".
 * A fixed item is weight × base points; a ranged one shows the range the assessor may give.
 */
export function itemPoints(item: RubricItem, basePoints: number): { figure: string; per: string; note?: string } {
  const unit = UNIT_LABEL[item.unit];
  const per = item.unit_divisor !== 1 ? `ต่อ ${formatNumber(item.unit_divisor)} ${unit}` : `ต่อ${unit}`;
  if (item.weight_mode === 'fixed') return { figure: formatNumber(round2((item.weight ?? 0) * basePoints)), per };
  const scale = item.range_basis === 'points' ? 1 : basePoints;
  const low = formatNumber(round2((item.weight_min ?? 0) * scale));
  const high = formatNumber(round2((item.weight_max ?? 0) * scale));
  const who = item.assessor_position ? POSITION_LABEL[item.assessor_position] : 'ผู้ประเมิน';
  return { figure: `${low}–${high}`, per, note: `${who}ให้ค่า` };
}

/**
 * A same-page jump is a plain anchor so the browser sets `:target` (Link moves with pushState,
 * which does not); a link to another page stays a Link.
 */
function Anchor({ href, ...props }: { href: string } & Omit<ComponentProps<'a'>, 'href'>) {
  return href.startsWith('#') ? <a href={href} {...props} /> : <Link href={href} {...props} />;
}

/** The categories with their caps as thin bars, each row jumping to that category */
export function CategoryCaps({
  categories,
  hrefFor,
}: {
  categories: RubricFormCategory[];
  hrefFor: (category: RubricFormCategory) => string;
}) {
  const largest = Math.max(1, ...categories.map((category) => category.cap));
  return (
    <ul className="divide-y divide-line-soft border-y border-line-soft">
      {categories.map((category, index) => (
        <li key={category.id}>
          <Anchor
            href={hrefFor(category)}
            className="group grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,16rem)_1fr_auto]"
          >
            <span className="col-start-1 row-start-1 text-sm font-medium text-ink transition-colors group-hover:text-brand">
              <span className="mr-2 tabular-nums text-ink-muted">{category.code}</span>
              {category.name_th}
            </span>
            <span
              aria-hidden
              className="col-span-2 col-start-1 row-start-2 h-1.5 overflow-hidden rounded-full bg-line-soft sm:col-span-1 sm:col-start-2 sm:row-start-1"
            >
              <span
                className="meter-fill block h-full rounded-full bg-ink-muted/60 transition-colors group-hover:bg-brand"
                style={{ width: `${(category.cap / largest) * 100}%`, ['--d' as string]: `${index * 50}ms` }}
              />
            </span>
            <span className="col-start-2 row-start-1 text-right text-sm tabular-nums text-ink sm:col-start-3">
              {formatNumber(category.cap)}
              <span className="ml-1 text-xs text-ink-muted">คะแนน</span>
            </span>
          </Anchor>
        </li>
      ))}
    </ul>
  );
}

function ItemRow({ item, basePoints }: { item: RubricItem; basePoints: number }) {
  const points = itemPoints(item, basePoints);
  const tier =
    item.tier_min !== null || item.tier_max !== null ? `นักศึกษา ${item.tier_min ?? 0}–${item.tier_max ?? '∞'} คน` : null;
  const meta = [points.note, tier, ...itemRules(item)].filter(Boolean).join(' · ');
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-ink">{item.label_th}</p>
        {meta ? <p className="mt-0.5 text-sm leading-relaxed text-ink-muted">{meta}</p> : null}
      </div>
      <p className="shrink-0 text-right">
        <span className="block text-lg font-semibold tabular-nums text-ink">{points.figure}</span>
        <span className="block text-[13px] text-ink-muted">{points.per}</span>
      </p>
    </li>
  );
}

function SectionBlock({ section, basePoints }: { section: RubricFormSection; basePoints: number }) {
  const items = section.items.filter((item) => item.is_active);
  const limits = [
    section.cap !== null ? `เพดาน ${formatNumber(section.cap)}` : null,
    section.max_entries !== null ? `ไม่เกิน ${section.max_entries} แถว` : null,
  ].filter(Boolean);
  return (
    <div className="grid grid-cols-[3.5rem_1fr] gap-x-3 sm:grid-cols-[4.5rem_1fr]">
      <p className="pt-3.5 text-sm tabular-nums text-ink-muted">{section.code}</p>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
          <h3 className="text-[15px] font-semibold text-ink">{section.name_th}</h3>
          {limits.length > 0 ? <p className="text-xs tabular-nums text-ink-muted">{limits.join(' · ')}</p> : null}
        </div>
        {items.length > 0 ? (
          <ul className="divide-y divide-line-soft">
            {items.map((item) => (
              <ItemRow key={item.id} item={item} basePoints={basePoints} />
            ))}
          </ul>
        ) : null}
      </div>
      {section.children.length > 0 ? (
        <div className="col-span-2 pl-6">
          {section.children.map((child) => (
            <SectionBlock key={child.id} section={child} basePoints={basePoints} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** One category of the criteria: its cap up top, then each clause with what its items are worth */
export function CategoryBlock({ category, basePoints }: { category: RubricFormCategory; basePoints: number }) {
  return (
    <section
      id={`category-${category.id}`}
      className="criteria-category scroll-mt-24 border-t border-line pt-6 lg:scroll-mt-28"
    >
      <header className="criteria-category-head relative isolate flex items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-ink">
          <span className="mr-2 tabular-nums text-ink-muted">หมวด {category.code}</span>
          {category.name_th}
        </h2>
        <p className="shrink-0 text-right">
          <span className="block text-xs text-ink-muted">เพดานหมวด</span>
          <span className="block text-xl font-semibold tabular-nums text-ink">{formatNumber(category.cap)}</span>
        </p>
      </header>
      {category.sections.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">ยังไม่มีข้อในหมวดนี้</p>
      ) : (
        <div className="mt-2 divide-y divide-line">
          {category.sections.map((section) => (
            <SectionBlock key={section.id} section={section} basePoints={basePoints} />
          ))}
        </div>
      )}
    </section>
  );
}
