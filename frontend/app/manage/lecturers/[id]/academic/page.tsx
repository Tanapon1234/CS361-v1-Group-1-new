import type { Metadata } from 'next';
import { ExternalLink, PencilLine, Plus } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import {
  createEducation,
  createPublicationProfile,
  deleteEducation,
  deletePublicationProfile,
  replaceLecturerExpertise,
  replaceLecturerResearchInterests,
  updateEducation,
  updatePublicationProfile,
} from '@/app/manage/actions/academic';
import { ActionForm } from '@/components/manage/action-form';
import { FormDialog } from '@/components/manage/form-dialog';
import { LecturerHeader } from '@/components/manage/lecturer-tabs';
import { TagPicker } from '@/components/manage/tag-picker';
import { Field, Notice, Section, inputClass, linkClass, secondaryButtonClass } from '@/components/manage/ui';
import { keepToSelf } from '@/lib/auth/guards';
import { canEditLecturer, isAdmin } from '@/lib/auth/permissions';
import {
  MAX_PAGE,
  getLecturer,
  listEducations,
  listExpertise,
  listLecturerExpertise,
  listLecturerPublications,
  listLecturerResearchInterests,
  listPublicationProfiles,
  listResearchInterests,
  settle,
} from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import { isStaffAccount } from '@/lib/staff-account';
import type { Education, PublicationProfile } from '@/types/backend';

export const metadata: Metadata = { title: 'ข้อมูลวิชาการ' };

function EducationInputs({ education }: { education?: Education }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="วุฒิ">
        <input
          name="degree"
          placeholder="เช่น Ph.D."
          defaultValue={education?.degree ?? ''}
          maxLength={100}
          className={inputClass}
        />
      </Field>
      <Field label="สาขา">
        <input name="field" defaultValue={education?.field ?? ''} maxLength={255} className={inputClass} />
      </Field>
      <Field label="สถาบัน" className="sm:col-span-2">
        <input name="institution" defaultValue={education?.institution ?? ''} maxLength={500} className={inputClass} />
      </Field>
      <Field label="ประเทศ">
        <input name="country" defaultValue={education?.country ?? ''} maxLength={100} className={inputClass} />
      </Field>
      <Field label="ปีที่จบ">
        <input
          name="graduation_year"
          inputMode="numeric"
          defaultValue={education?.graduation_year ?? ''}
          maxLength={10}
          className={inputClass}
        />
      </Field>
    </div>
  );
}

function ProfileInputs({ profile }: { profile?: PublicationProfile }) {
  return (
    <div className="grid gap-4">
      <Field label="ผู้ให้บริการ">
        <input
          name="provider"
          required
          maxLength={100}
          placeholder="เช่น Google Scholar, Scopus, ORCID"
          defaultValue={profile?.provider}
          className={inputClass}
        />
      </Field>
      <Field label="ลิงก์">
        <input
          name="url"
          type="url"
          required
          placeholder="https://"
          defaultValue={profile?.url}
          className={inputClass}
        />
      </Field>
    </div>
  );
}

/** The link as people read it: host and path, without the scheme or a long query */
function shortUrl(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.host.replace(/^www\./, '')}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return url;
  }
}

/** The quiet text button that opens a row's edit dialog */
const rowEditClass =
  'inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm text-ink-muted transition-colors hover:bg-line-soft hover:text-ink';
const addClass = `${secondaryButtonClass} mt-4 inline-flex items-center gap-1.5`;

export default async function LecturerAcademicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await keepToSelf(id);
  const [lecturer, me] = await Promise.all([getLecturer(id), getCurrentUser()]);
  // department staff have no academic data, photo or CV
  if (await isStaffAccount(id, me)) redirect(`/manage/lecturers/${id}`);
  if (!lecturer) notFound();
  const editable = canEditLecturer(me, id);

  // Each section loads on its own, so one failing call shows a note instead of breaking the page
  const [interests, allInterests, expertise, allExpertise, educations, profiles, publications] = await Promise.all([
    settle(listLecturerResearchInterests(id)),
    settle(listResearchInterests({ limit: MAX_PAGE })),
    settle(listLecturerExpertise(id)),
    settle(listExpertise({ limit: MAX_PAGE })),
    settle(listEducations(id)),
    settle(listPublicationProfiles(id)),
    settle(listLecturerPublications(id)),
  ]);
  const chosenInterests = new Set(interests.data?.items.map((i) => i.research_interest_id));
  const chosenExpertise = new Set(expertise.data?.items.map((e) => e.expertise_id));

  const admin = isAdmin(me);
  const educationRows = educations.data?.items ?? [];
  const profileRows = profiles.data?.items ?? [];
  const publicationRows = publications.data?.items ?? [];

  return (
    // A section straight under the tabs drops its own rule, so the tabs line is the only one
    <div className="space-y-10 [&>nav+section]:border-t-0 [&>nav+section]:pt-0">
      <LecturerHeader lecturer={lecturer} current={`/manage/lecturers/${id}/academic`} />

      {interests.error || allInterests.error ? (
        <Section title="หัวข้อวิจัยที่สนใจ">
          <Notice tone="error">{interests.error ?? allInterests.error}</Notice>
        </Section>
      ) : (
        <TagPicker
          title="หัวข้อวิจัยที่สนใจ"
          description={
            admin ? (
              <>
                เลือกจากรายการกลาง เพิ่มรายการได้ที่{' '}
                <Link href="/manage/research-interests" className={linkClass}>
                  หัวข้อวิจัย
                </Link>
              </>
            ) : (
              'เลือกจากรายการกลาง ถ้าไม่มีหัวข้อที่ต้องการ แจ้งผู้ดูแลระบบ'
            )
          }
          name="research_interest_ids"
          noun="หัวข้อ"
          options={(allInterests.data?.items ?? []).map((i) => ({ id: i.research_interest_id, label: i.name }))}
          chosen={[...chosenInterests]}
          action={replaceLecturerResearchInterests.bind(null, id)}
          editable={editable}
        />
      )}

      {expertise.error || allExpertise.error ? (
        <Section title="ความเชี่ยวชาญ">
          <Notice tone="error">{expertise.error ?? allExpertise.error}</Notice>
        </Section>
      ) : (
        <TagPicker
          title="ความเชี่ยวชาญ"
          description={
            admin ? (
              <>
                เลือกจากรายการกลาง เพิ่มรายการได้ที่{' '}
                <Link href="/manage/expertise" className={linkClass}>
                  ความเชี่ยวชาญ
                </Link>
              </>
            ) : (
              'เลือกจากรายการกลาง ถ้าไม่มีที่ต้องการ แจ้งผู้ดูแลระบบ'
            )
          }
          name="expertise_ids"
          noun="ความเชี่ยวชาญ"
          look="lines"
          options={(allExpertise.data?.items ?? []).map((e) => ({ id: e.expertise_id, label: e.description }))}
          chosen={[...chosenExpertise]}
          action={replaceLecturerExpertise.bind(null, id)}
          editable={editable}
        />
      )}

      <Section title="ประวัติการศึกษา">
        {educations.error ? (
          <Notice tone="error">{educations.error}</Notice>
        ) : educationRows.length === 0 ? (
          <p className="text-sm text-ink-muted">ยังไม่มีประวัติการศึกษา</p>
        ) : (
          <ul className="divide-y divide-line-soft border-y border-line-soft">
            {educationRows.map((education) => (
              <li key={education.education_id} className="flex items-start justify-between gap-4 py-4">
                <div className="min-w-0">
                  <p className="font-medium text-ink">
                    {[education.degree, education.field].filter(Boolean).join(' ') || 'ไม่ระบุวุฒิ'}
                  </p>
                  <p className="mt-0.5 text-sm text-ink-muted">
                    {[education.institution, education.country, education.graduation_year]
                      .filter(Boolean)
                      .join(' · ') || 'ไม่ระบุสถาบัน'}
                  </p>
                </div>
                {editable ? (
                  <FormDialog
                    triggerLabel={
                      <>
                        <PencilLine aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                        แก้ไข
                      </>
                    }
                    triggerAriaLabel={`แก้ไข ${education.degree ?? 'ประวัติการศึกษา'}`}
                    triggerClassName={rowEditClass}
                    title="แก้ไขประวัติการศึกษา"
                  >
                    <ActionForm action={updateEducation.bind(null, id, education.education_id)}>
                      <EducationInputs education={education} />
                    </ActionForm>
                    <div className="mt-6 flex items-center justify-between gap-3 border-t border-line-soft py-4">
                      <p className="text-sm text-ink-muted">บันทึกผิดหรือไม่ต้องการแล้ว</p>
                      <ActionForm
                        inline
                        variant="danger"
                        submitLabel="ลบ"
                        confirmText="ลบประวัติการศึกษานี้?"
                        action={deleteEducation.bind(null, id, education.education_id)}
                      />
                    </div>
                  </FormDialog>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {editable ? (
          <FormDialog
            triggerLabel={
              <>
                <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                เพิ่มประวัติการศึกษา
              </>
            }
            triggerClassName={addClass}
            title="เพิ่มประวัติการศึกษา"
          >
            <ActionForm action={createEducation.bind(null, id)} submitLabel="เพิ่ม" resetOnSuccess>
              <EducationInputs />
            </ActionForm>
          </FormDialog>
        ) : null}
      </Section>

      <Section title="โปรไฟล์ทางวิชาการภายนอก" description="เช่น Google Scholar, Scopus, ORCID">
        {profiles.error ? (
          <Notice tone="error">{profiles.error}</Notice>
        ) : profileRows.length === 0 ? (
          <p className="text-sm text-ink-muted">ยังไม่มีโปรไฟล์</p>
        ) : (
          <ul className="divide-y divide-line-soft border-y border-line-soft">
            {profileRows.map((profile) => (
              <li key={profile.publication_profile_id} className="flex items-start justify-between gap-4 py-4">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{profile.provider}</p>
                  <a
                    href={profile.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-ink-muted hover:text-brand"
                  >
                    <span className="truncate">{shortUrl(profile.url)}</span>
                    <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    <span className="sr-only">(เปิดแท็บใหม่)</span>
                  </a>
                </div>
                {editable ? (
                  <FormDialog
                    triggerLabel={
                      <>
                        <PencilLine aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                        แก้ไข
                      </>
                    }
                    triggerAriaLabel={`แก้ไข ${profile.provider}`}
                    triggerClassName={rowEditClass}
                    title={`แก้ไข ${profile.provider}`}
                  >
                    <ActionForm action={updatePublicationProfile.bind(null, id, profile.publication_profile_id)}>
                      <ProfileInputs profile={profile} />
                    </ActionForm>
                    <div className="mt-6 flex items-center justify-between gap-3 border-t border-line-soft py-4">
                      <p className="text-sm text-ink-muted">ไม่ใช้โปรไฟล์นี้แล้ว</p>
                      <ActionForm
                        inline
                        variant="danger"
                        submitLabel="ลบ"
                        confirmText={`ลบโปรไฟล์ ${profile.provider}?`}
                        action={deletePublicationProfile.bind(null, id, profile.publication_profile_id)}
                      />
                    </div>
                  </FormDialog>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {editable ? (
          <FormDialog
            triggerLabel={
              <>
                <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                เพิ่มโปรไฟล์
              </>
            }
            triggerClassName={addClass}
            title="เพิ่มโปรไฟล์ทางวิชาการ"
          >
            <ActionForm action={createPublicationProfile.bind(null, id)} submitLabel="เพิ่ม" resetOnSuccess>
              <ProfileInputs />
            </ActionForm>
          </FormDialog>
        ) : null}
      </Section>

      <Section
        title="ผลงานตีพิมพ์"
        description={
          <>
            ผลงานที่มีอาจารย์ท่านนี้เป็นผู้แต่ง แก้ไขได้ที่{' '}
            <Link href="/manage/publications" className={linkClass}>
              ผลงานตีพิมพ์
            </Link>
          </>
        }
      >
        {publications.error ? (
          <Notice tone="error">{publications.error}</Notice>
        ) : publicationRows.length === 0 ? (
          <p className="text-sm text-ink-muted">ยังไม่มีผลงาน</p>
        ) : (
          <ul className="divide-y divide-line-soft border-y border-line-soft">
            {publicationRows.map((publication) => (
              <li key={publication.publication_id} className="py-4">
                <Link
                  href={`/manage/publications/${publication.publication_id}`}
                  className="font-medium text-ink transition-colors hover:text-brand"
                >
                  {publication.title}
                </Link>
                <p className="mt-0.5 text-sm text-ink-muted tabular-nums">
                  {[
                    publication.venue,
                    publication.publication_year,
                    publication.author_order ? `ผู้แต่งลำดับที่ ${publication.author_order}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
