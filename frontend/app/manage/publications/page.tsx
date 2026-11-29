import type { Metadata } from 'next';
import { ExternalLink, Plus, Search } from 'lucide-react';
import Link from 'next/link';

import { createPublication } from '@/app/manage/actions/academic';
import { ActionForm } from '@/components/manage/action-form';
import { FormDialog } from '@/components/manage/form-dialog';
import { LecturerMultiSelect } from '@/components/manage/lecturer-multiselect';
import { PublicationFields } from '@/components/manage/publication-fields';
import {
  PageHeader,
  Pager,
  buttonClass,
  inputClass,
  intParam,
  param,
  secondaryButtonClass,
  withQuery,
} from '@/components/manage/ui';
import { canManageAnyPublication, isLecturerOnly } from '@/lib/auth/permissions';
import { MAX_PAGE, PAGE_SIZE, listLecturers, listMyPublications, listPublications } from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';

export const metadata: Metadata = { title: 'ผลงานตีพิมพ์' };

export default async function PublicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = param(params.q);
  const year = intParam(params.publication_year);
  const offset = intParam(params.offset) ?? 0;
  const me = await getCurrentUser();
  // A plain lecturer works with their own list only; the central list of everyone's works
  // is for staff and viewers
  const mine = isLecturerOnly(me) && me ? me.lecturer.lecturer_id : null;
  const [publications, lecturers] = await Promise.all([
    mine
      ? listMyPublications(mine, { q, publication_year: year, limit: PAGE_SIZE, offset })
      : listPublications({ q, publication_year: year, limit: PAGE_SIZE, offset }),
    listLecturers({ is_active: true, limit: MAX_PAGE }),
  ]);
  const manage = canManageAnyPublication(me);

  const searching = Boolean(q || year);

  const addButton = (
    <FormDialog
      triggerLabel={
        <>
          <Plus aria-hidden className="h-4 w-4" strokeWidth={2} />
          เพิ่มผลงาน
        </>
      }
      triggerClassName={buttonClass}
      title={mine ? 'เพิ่มผลงานของฉัน' : 'เพิ่มผลงาน'}
      subtitle="DOI ต้องไม่ซ้ำกับผลงานที่มีอยู่"
    >
      <ActionForm action={createPublication} submitLabel="เพิ่มผลงาน">
        <PublicationFields />
        {/* A group, not a Field: Field is a <label>, and the checklist holds labels of its own */}
        <div role="group" aria-labelledby="publication-authors" className="mt-4 text-sm">
          <p id="publication-authors" className="mb-1 font-medium text-ink">
            ผู้แต่งในคณะ
          </p>
          <LecturerMultiSelect
            name="lecturer_ids"
            lecturers={lecturers.items}
            defaultValue={me && !manage ? [me.lecturer.lecturer_id] : []}
          />
          <p className="mt-1 text-xs text-ink-muted">
            {manage ? 'ติ๊กได้หลายคน ลำดับผู้แต่งตามลำดับในรายการ' : 'ต้องมีชื่อคุณอยู่ด้วย เพิ่มได้เฉพาะผลงานของตัวเอง ติ๊กผู้แต่งร่วมได้หลายคน'}
          </p>
        </div>
      </ActionForm>
    </FormDialog>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={mine ? 'ผลงานตีพิมพ์ของฉัน' : 'ผลงานตีพิมพ์'}
        description={
          mine
            ? `ผลงานที่คุณเป็นผู้แต่ง ${publications.meta.total} รายการ`
            : `ผลงานของอาจารย์ในคณะ ${publications.meta.total} รายการ`
        }
        actions={addButton}
      />

      <form role="search" className="grid grid-cols-[1fr_5.5rem_auto] gap-2 sm:grid-cols-[1fr_8rem_auto]">
        <label className="relative">
          <span className="sr-only">ค้นหาผลงานจากชื่อ แหล่งตีพิมพ์ หรือ DOI</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
            strokeWidth={1.5}
          />
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="ชื่อ วารสาร หรือ DOI"
            className={`${inputClass} pl-9`}
          />
        </label>
        <input
          name="publication_year"
          type="number"
          inputMode="numeric"
          defaultValue={year}
          placeholder="ปี ค.ศ."
          className={inputClass}
          aria-label="ปี ค.ศ."
        />
        <button type="submit" className={secondaryButtonClass}>
          ค้นหา
        </button>
      </form>

      {publications.items.length === 0 ? (
        <div className="border-y border-line-soft py-10 text-center">
          <p className="text-sm text-ink-muted">
            {searching ? 'ไม่พบผลงานที่ตรงกับคำค้น' : mine ? 'ยังไม่มีผลงานของคุณ' : 'ยังไม่มีผลงาน'}
          </p>
          {searching ? (
            <Link
              href="/manage/publications"
              className="mt-2 inline-block text-sm text-ink-muted underline hover:text-brand"
            >
              ล้างคำค้น
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className="divide-y divide-line-soft border-y border-line-soft">
          {publications.items.map((publication) => (
            <li key={publication.publication_id} className="flex gap-4 py-4 sm:gap-6">
              <p className="w-12 shrink-0 pt-0.5 text-sm text-ink-muted tabular-nums">
                {publication.publication_year ?? '–'}
              </p>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/manage/publications/${publication.publication_id}`}
                  className="font-medium text-ink transition-colors hover:text-brand"
                >
                  {publication.title}
                </Link>
                {publication.venue || publication.doi ? (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                    {publication.venue ? <span>{publication.venue}</span> : null}
                    {publication.doi ? (
                      <a
                        href={`https://doi.org/${publication.doi}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 font-mono text-xs break-all hover:text-brand"
                      >
                        {publication.doi}
                        <ExternalLink aria-hidden className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                        <span className="sr-only">(เปิดแท็บใหม่)</span>
                      </a>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pager
        total={publications.meta.total}
        limit={PAGE_SIZE}
        offset={offset}
        hrefFor={(next) => withQuery('/manage/publications', { q, publication_year: year, offset: next })}
      />
    </div>
  );
}
