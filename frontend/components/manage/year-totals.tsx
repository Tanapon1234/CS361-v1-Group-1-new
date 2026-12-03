import { FileSpreadsheet } from 'lucide-react';

import { Table, Td, linkClass } from '@/components/manage/ui';
import { formatScore } from '@/lib/backend/labels';
import type { TotalsCategory, YearTotal } from '@/lib/department-totals';

/**
 * The department's totals year by year (#413): how many lecturers have data and the sum of their
 * capped scores per category. `current` marks the year the rest of the page shows.
 */
export function YearTotals({
  years,
  categories,
  current,
  basis,
  exportHref,
  format = formatScore,
}: {
  years: YearTotal[];
  categories: TotalsCategory[];
  current?: number;
  basis: string;
  exportHref?: string;
  /** How the page around it writes scores, so the same number reads the same */
  format?: (value: number) => string;
}) {
  return (
    <section aria-labelledby="year-totals" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div>
          <h2 id="year-totals" className="text-base font-semibold text-ink">
            ยอดรวมทั้งสาขา รายปี
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{basis}</p>
        </div>
        {exportHref ? (
          <a href={exportHref} download className={`${linkClass} inline-flex items-center gap-1.5 text-sm`}>
            <FileSpreadsheet aria-hidden size={16} strokeWidth={1.75} />
            ดาวน์โหลด Excel
          </a>
        ) : null}
      </div>
      {years.length === 0 ? (
        <p className="text-sm text-ink-muted">ยังไม่มีข้อมูล</p>
      ) : (
        <Table
          head={[
            'ปีการศึกษา',
            'อาจารย์ที่มีข้อมูล',
            ...categories.map((c) => (
              <span key={c.code} title={c.name}>
                {c.code}. {c.name}
              </span>
            )),
            'รวม',
          ]}
        >
          {years.map((year) => (
            <tr key={year.year} className={year.year === current ? 'bg-surface-alt' : undefined}>
              <Td className={year.year === current ? 'font-semibold text-ink' : 'text-ink'}>{year.year}</Td>
              <Td className="text-right">{year.people} คน</Td>
              {categories.map((c) => (
                <Td key={c.code} className="text-right">
                  {format(year.scores[c.code] ?? 0)}
                </Td>
              ))}
              <Td className="text-right font-semibold text-ink">{format(year.total)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
