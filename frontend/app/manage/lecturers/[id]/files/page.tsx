import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ExternalLink, FileText, UserRound } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';

import { deleteLecturerFile, finishLecturerFileUpload, startLecturerFileUpload } from '@/app/manage/actions/academic';
import { ActionForm } from '@/components/manage/action-form';
import { FileUpload } from '@/components/manage/file-upload';
import { LecturerHeader } from '@/components/manage/lecturer-tabs';
import { Section, linkClass } from '@/components/manage/ui';
import { keepToSelf } from '@/lib/auth/guards';
import { canEditLecturer } from '@/lib/auth/permissions';
import { getLecturer } from '@/lib/backend/api';
import { backendOrNull, getCurrentUser } from '@/lib/backend/client';
import { isStaffAccount } from '@/lib/staff-account';
import type { FileDownload } from '@/types/backend';

export const metadata: Metadata = { title: 'รูปและ CV' };

/** The preview on the left and what you can do with the file on the right; the preview shrinks on a phone */
function FileBlock({ preview, children }: { preview: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 sm:gap-6">
      <div className="w-20 shrink-0 sm:w-40">{preview}</div>
      <div className="min-w-0 flex-1 space-y-4 sm:pt-1">{children}</div>
    </div>
  );
}

export default async function LecturerFilesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await keepToSelf(id);
  const [lecturer, me] = await Promise.all([getLecturer(id), getCurrentUser()]);
  // department staff have no academic data, photo or CV
  if (await isStaffAccount(id, me)) redirect(`/manage/lecturers/${id}`);
  if (!lecturer) notFound();
  const editable = canEditLecturer(me, id);
  // Only whether a CV is there: signing its URL costs no S3 call. undefined = could not tell
  const cv = await backendOrNull<FileDownload>(`/lecturers/${encodeURIComponent(id)}/cv`).catch(() => undefined);
  const hasImage = Boolean(lecturer.profile_image_url);

  return (
    // A section straight under the tabs drops its own rule, so the tabs line is the only one
    <div className="space-y-10 [&>nav+section]:border-t-0 [&>nav+section]:pt-0">
      <LecturerHeader lecturer={lecturer} current={`/manage/lecturers/${id}/files`} />

      <Section title="รูปประจำตัว" description="แสดงบนหัวโปรไฟล์นี้และหน้าอาจารย์ของเว็บคณะ">
        <FileBlock
          preview={
            lecturer.profile_image_url ? (
              // The column holds an S3 key; this route redirects to a short-lived URL
              // eslint-disable-next-line @next/next/no-img-element -- signed S3 URL, not worth the image optimizer
              <img
                src={`/manage/lecturers/${id}/profile-image?v=${encodeURIComponent(lecturer.profile_image_url)}`}
                alt={`รูปประจำตัวของ ${lecturer.name_th}`}
                className="aspect-square w-full rounded-xl border border-line sm:rounded-2xl bg-surface-alt object-cover"
              />
            ) : (
              <div
                aria-hidden
                className="grid aspect-square w-full place-items-center rounded-xl border border-line sm:rounded-2xl bg-surface-alt text-ink-muted"
              >
                <UserRound className="h-8 w-8 sm:h-12 sm:w-12" strokeWidth={1.25} />
              </div>
            )
          }
        >
          <div>
            <p className="text-sm font-medium text-ink">{hasImage ? 'รูปปัจจุบัน' : 'ยังไม่มีรูป'}</p>
            <p className="mt-1 text-sm text-ink-muted">JPEG, PNG หรือ WebP ไม่เกิน 5 MB รูปสี่เหลี่ยมจัตุรัสจะพอดีที่สุด</p>
          </div>
          {editable ? (
            <>
              <FileUpload
                accept="image/jpeg,image/png,image/webp"
                start={startLecturerFileUpload.bind(null, id, 'profile-image')}
                finish={finishLecturerFileUpload.bind(null, id, 'profile-image')}
                chooseLabel={hasImage ? 'เลือกรูปใหม่' : 'เลือกรูป'}
                submitLabel="อัปโหลดรูป"
              />
              {hasImage ? (
                <ActionForm
                  inline
                  variant="danger"
                  submitLabel="ลบรูป"
                  confirmText="ลบรูปประจำตัว?"
                  action={deleteLecturerFile.bind(null, id, 'profile-image')}
                />
              ) : null}
            </>
          ) : null}
        </FileBlock>
      </Section>

      <Section title="CV" description="ให้ดาวน์โหลดจากหน้าอาจารย์ของเว็บคณะ">
        <FileBlock
          preview={
            // A page standing for the document, upright like A4
            <div
              aria-hidden
              className={`grid aspect-[3/4] w-3/4 place-items-center rounded-xl border border-line ${
                cv ? 'bg-surface text-ink' : 'bg-surface-alt text-ink-muted'
              }`}
            >
              <span className="flex flex-col items-center gap-1.5">
                <FileText className="h-6 w-6 sm:h-10 sm:w-10" strokeWidth={1.25} />
                <span className="text-xs font-medium tracking-wide">PDF</span>
              </span>
            </div>
          }
        >
          <div>
            {cv ? (
              <a
                href={`/manage/lecturers/${id}/cv`}
                target="_blank"
                rel="noreferrer"
                className={`${linkClass} inline-flex items-center gap-1.5 text-sm`}
              >
                เปิด CV ปัจจุบัน
                <ExternalLink aria-hidden className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="sr-only">(เปิดแท็บใหม่)</span>
              </a>
            ) : (
              <p className="text-sm font-medium text-ink">{cv === null ? 'ยังไม่มี CV' : 'ตรวจไม่ได้ว่ามี CV หรือยัง'}</p>
            )}
            <p className="mt-1 text-sm text-ink-muted">PDF ไม่เกิน 10 MB ไฟล์ใหม่จะแทนที่ไฟล์เดิม</p>
          </div>
          {editable ? (
            <>
              <FileUpload
                accept="application/pdf"
                start={startLecturerFileUpload.bind(null, id, 'cv')}
                finish={finishLecturerFileUpload.bind(null, id, 'cv')}
                chooseLabel={cv ? 'เลือก CV ใหม่' : 'เลือกไฟล์ CV'}
                submitLabel="อัปโหลด CV"
              />
              {cv !== null ? (
                <ActionForm
                  inline
                  variant="danger"
                  submitLabel="ลบ CV"
                  confirmText="ลบ CV?"
                  action={deleteLecturerFile.bind(null, id, 'cv')}
                />
              ) : null}
            </>
          ) : null}
        </FileBlock>
      </Section>
    </div>
  );
}
