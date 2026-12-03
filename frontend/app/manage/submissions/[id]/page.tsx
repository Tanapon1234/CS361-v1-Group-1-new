import {
  Check,
  CircleAlert,
  CircleCheck,
  Download,
  FileText,
  Hourglass,
  FileSpreadsheet,
  Paperclip,
  Pencil,
  PencilLine,
  Plus,
  Printer,
  Send,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import {
  confirmEntry,
  createEntry,
  deleteEntry,
  deleteEvidence,
  deleteSubmission,
  finishEvidenceUpload,
  importEntries,
  signSubmission,
  withdrawSubmission,
  startEvidenceUpload,
  updateEntry,
} from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { CsvImport } from '@/components/manage/csv-import';
import { EntryFields } from '@/components/manage/entry-fields';
import { ApproveGate, FillReturnNotes, ReviewMark } from '@/components/manage/review-marks';
import { FormDialog } from '@/components/manage/form-dialog';
import { FileUpload } from '@/components/manage/file-upload';
import { ScoreRing } from '@/components/manage/next-task';
import { SheetTrack } from '@/components/manage/round-sheet-list';
import { ownerLockReason } from '@/lib/round-lock';
import { SheetCategory } from '@/components/manage/sheet-category';
import {
  Badge,
  EmptyNote,
  Field,
  Notice,
  PageHeader,
  Section,
  StatusBadge,
  inputClass,
  linkClass,
  secondaryButtonClass,
} from '@/components/manage/ui';
import { canReview, canSign, hasRole } from '@/lib/auth/permissions';
import {
  getLecturer,
  getPublication,
  getRound,
  getRubricForm,
  getSubmission,
  getSubmissionSummary,
  getSubmissionTotals,
  getTeachingOffering,
  listTeachingOfferings,
  listApprovals,
  listReviewerAssignments,
  listMyReviewAssignments,
  listEntryAssessments,
  listEvidence,
  listLecturers,
  listMyPublications,
  MAX_PAGE,
  settle,
} from '@/lib/backend/api';
import { getCurrentUser } from '@/lib/backend/client';
import {
  DATA_SOURCE_LABEL,
  EDITABLE_STATUSES,
  POSITION_LABEL,
  RANK_LABEL,
  SIGNER_ROLE_LABEL,
  UNIT_LABEL,
  WORKFLOW_STEP,
  formatBytes,
  formatDateTime,
  formatNumber,
  formatScore,
  offeringLabel,
} from '@/lib/backend/labels';
import type { Entry, RubricFormSection, RubricItem } from '@/types/backend';

export const metadata: Metadata = { title: 'ใบภาระงาน' };

function allSections(sections: RubricFormSection[]): RubricFormSection[] {
  return sections.flatMap((section) => [section, ...allSections(section.children)]);
}

function detailsText(entry: Entry): string {
  return Object.entries(entry.details ?? {})
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(' · ');
}

export default async function SubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const submission = await getSubmission(id);
  if (!submission) notFound();

  const round = await getRound(submission.round_id);
  const [form, summary, totals, approvals, owner, lecturers, me] = await Promise.all([
    round ? getRubricForm(round.rubric_version_id) : Promise.resolve(null),
    getSubmissionSummary(id),
    getSubmissionTotals(id),
    listApprovals(id),
    getLecturer(submission.lecturer_id),
    listLecturers({ limit: MAX_PAGE }),
    getCurrentUser(),
  ]);
  if (!form) notFound();

  const items = new Map<number, RubricItem>();
  const sections = form.categories.flatMap((category) =>
    allSections(category.sections).map((section) => ({ category, section }))
  );
  for (const { section } of sections) for (const item of section.items) items.set(item.id, item);
  const lecturerName = new Map(lecturers.items.map((l) => [l.lecturer_id, l.name_th]));

  // A closed round changes nothing: the sheet is view only
  const roundClosed = !!round && !round.is_open;
  const isOwner = me?.lecturer.lecturer_id === submission.lecturer_id;
  // The first step is signed by the reviewer assigned to this lecturer in this round; with
  // nobody assigned, the department head may sign it (backend: SubmissionService)
  const step = WORKFLOW_STEP[submission.status];
  let signs = !!step && canSign(me, step.role, submission);
  const myAssignments = canReview(me) && !isOwner ? await settle(listMyReviewAssignments()) : null;
  const assignedToMe = !!myAssignments?.data?.items.some(
    (item) => item.round_id === submission.round_id && item.reviewee_id === submission.lecturer_id
  );
  if (step?.role === 'reviewer' && me) {
    const isHead = canSign(me, 'dept_chair', submission) && !isOwner;
    const anyReviewer = isHead
      ? await settle(
          listReviewerAssignments({ round_id: submission.round_id, reviewee_id: submission.lecturer_id })
        )
      : null;
    signs = assignedToMe || (isHead && anyReviewer?.data?.items.length === 0);
  }
  // Staff in the same department may draft entries too, pending the owner's confirmation (V4)
  const staffDrafts =
    hasRole(me, 'staff') && me?.lecturer.department_id === submission.department_snapshot;
  // The owner's work stops when the round closes or passes its deadline (a returned sheet may
  // still be fixed after the deadline); the backend applies the same rule
  const lock = ownerLockReason(round, submission.status);
  const editable = (isOwner || staffDrafts) && EDITABLE_STATUSES.includes(submission.status) && !lock;
  // Someone checking this sheet (its assigned reviewer, or whoever signs the current step) only
  // reads it: no export, and a tick per line to keep track of what they have gone through
  const checking = !isOwner && (assignedToMe || signs);

  // The owner's publications to link a line to; titles of the ones already linked
  const myPublications = editable
    ? (await listMyPublications(submission.lecturer_id, { limit: MAX_PAGE })).items
    : [];
  const linkedIds = [
    ...new Set(submission.entries.map((entry) => entry.publication_id).filter((v): v is number => !!v)),
  ];
  const linked = new Map(
    (await Promise.all(linkedIds.map((publicationId) => getPublication(publicationId))))
      .filter((publication) => publication !== null)
      .map((publication) => [publication.publication_id, publication])
  );

  // Teaching offerings: the owner's confirmed ones of this round's year to pick from, and the
  // ones already claimed here (shown on the line)
  const ownerOfferings =
    editable && round
      ? ((await settle(listTeachingOfferings(submission.lecturer_id, { academic_year: round.academic_year }))).data
          ?.items ?? [])
      : [];
  const claimedIds = new Set(submission.entries.map((entry) => entry.teaching_offering_id).filter(Boolean));
  const offeringById = new Map(
    (
      await Promise.all(
        [...claimedIds].map(async (offeringId) => (await settle(getTeachingOffering(offeringId as string))).data)
      )
    )
      .filter((offering) => offering !== null)
      .map((offering) => [offering.id, offering])
  );
  const freeOfferings = ownerOfferings.filter((o) => o.confirmed_by_owner && !claimedIds.has(o.id));
  const offeringsFor = (entry: Entry) =>
    ownerOfferings.filter(
      (o) => o.confirmed_by_owner && (!claimedIds.has(o.id) || o.id === entry.teaching_offering_id)
    );

  // Evidence for every entry, assessments for the ranged ones (small numbers per form)
  const [evidence, assessments] = await Promise.all([
    Promise.all(submission.entries.map((entry) => settle(listEvidence(entry.id)))),
    Promise.all(
      submission.entries.map((entry) =>
        items.get(entry.item_id)?.weight_mode === 'ranged'
          ? settle(listEntryAssessments(entry.id))
          : Promise.resolve(null)
      )
    ),
  ]);
  const evidenceOf = new Map(submission.entries.map((entry, i) => [entry.id, evidence[i]]));
  const assessmentsOf = new Map(submission.entries.map((entry, i) => [entry.id, assessments[i]]));

  const unconfirmed = submission.entries.filter((entry) => !entry.confirmed_by_owner).length;
  const lastReturn = [...approvals.items].reverse().find((approval) => approval.decision === 'returned');
  const checks = [
    {
      ok: submission.entries.length > 0,
      text: submission.entries.length > 0 ? `มี ${submission.entries.length} รายการ` : 'ยังไม่มีรายการเลย',
    },
    {
      ok: summary.meets_min_required,
      text: `คะแนน ${formatScore(summary.capped_total)} จากขั้นต่ำ ${formatNumber(summary.min_required)}`,
    },
    {
      ok: summary.meets_min_teaching_credits,
      text: `หน่วยกิตสอน ${formatNumber(summary.teaching_credits)} จากขั้นต่ำ ${formatNumber(summary.min_teaching_credits)}`,
    },
    {
      ok: unconfirmed === 0,
      text: unconfirmed === 0 ? 'ยืนยันครบทุกรายการ' : `ยังไม่ยืนยัน ${unconfirmed} รายการ`,
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={`ใบภาระงาน: ${owner?.name_th ?? 'อาจารย์'}`}
        description={`${round?.name_th ?? ''} · เกณฑ์ ${form.code} · ${RANK_LABEL[submission.rank_snapshot]}`}
        back={{ href: '/manage/submissions', label: 'ใบภาระงาน' }}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={submission.status} />
            {checking ? null : (
              <a href={`/manage/submissions/${id}/export`} download className={secondaryButtonClass}>
                <Download aria-hidden size={15} strokeWidth={1.75} />
                Export
              </a>
            )}
            {checking ? null : (
              <Link href={`/manage/submissions/${id}/print`} className={secondaryButtonClass}>
                <Printer aria-hidden size={15} strokeWidth={1.75} />
                Export PDF
              </Link>
            )}
            {checking ? null : (
              <a href={`/manage/submissions/${id}/export?format=xlsx`} download className={secondaryButtonClass}>
                <FileSpreadsheet aria-hidden size={15} strokeWidth={1.75} />
                Export Excel
              </a>
            )}
            {editable && form ? (
              <FormDialog
                triggerLabel={
                  <>
                    <Upload aria-hidden size={15} strokeWidth={1.75} />
                    Import
                  </>
                }
                triggerClassName={secondaryButtonClass}
                title="นำเข้ารายการจาก CSV"
                subtitle="ดูตัวอย่างทุกแถวก่อน แล้วค่อยยืนยัน ระบบคำนวณคะแนนให้หลังนำเข้า"
              >
                <CsvImport
                  noun="รายการ"
                  columns="รหัสข้อ, จำนวน, ชื่อเรื่อง, สัดส่วนการมีส่วนร่วม (%), รหัสวิชา, ตอนเรียน, จำนวนนักศึกษา, หน่วยกิต, หมายเหตุ ไฟล์ตัวอย่างมีทุกข้อของเกณฑ์ กรอกจำนวนเฉพาะข้อที่มี ข้อที่เว้นจำนวนไว้จะถูกข้าม"
                  templateHref={`/manage/submissions/${id}/export?template=1`}
                  owner={{ id: submission.lecturer_id, name: owner?.name_th ?? 'อาจารย์' }}
                  source={{
                    kind: 'entries',
                    form,
                    existing: submission.entries,
                    action: importEntries.bind(null, id),
                  }}
                />
              </FormDialog>
            ) : null}
            {isOwner && submission.status === 'draft' ? (
              <ActionForm
                inline
                variant="danger"
                submitLabel={
                  <>
                    <Trash2 aria-hidden size={15} strokeWidth={1.75} />
                    ลบใบ
                  </>
                }
                confirmText="ลบใบภาระงานนี้ทั้งใบ รวมรายการและไฟล์แนบ?"
                action={deleteSubmission.bind(null, id)}
              />
            ) : null}
          </div>
        }
      />

      {!me ? (
        <Notice tone="error">
          ยังไม่ได้เลือกผู้ใช้งาน ทำได้แค่ดู <Link href="/manage/switch-user" className={linkClass}>เลือกผู้ใช้</Link>
        </Notice>
      ) : null}

      <section
        aria-label="ภาพรวมใบ"
        className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-6 rounded-2xl border border-line bg-surface p-4 sm:gap-x-8 sm:p-6"
      >
        <ScoreRing value={summary.capped_total} target={summary.min_required} />
        <SheetTrack status={submission.status} />
        <dl className="col-span-2 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line-soft pt-5 lg:grid-cols-4">
          <Fact
            label="เกณฑ์ขั้นต่ำ"
            value={summary.meets_min_required ? 'ผ่านแล้ว' : 'ยังไม่ผ่าน'}
            ok={summary.meets_min_required}
            hint={`ต้องได้อย่างน้อย ${formatNumber(summary.min_required)}`}
          />
          <Fact
            label="หน่วยกิตสอน"
            value={`${formatNumber(summary.teaching_credits)} / ${formatNumber(summary.min_teaching_credits)}`}
            ok={summary.meets_min_teaching_credits}
            hint={summary.meets_min_teaching_credits ? 'ครบขั้นต่ำแล้ว' : 'ยังไม่ครบขั้นต่ำ'}
          />
          <Fact
            label="คะแนนก่อนตัดเพดาน"
            value={formatScore(summary.raw_total)}
            hint={`เพดานรวม ${formatNumber(summary.overall_cap)}`}
          />
          <Fact
            label="รอผู้บริหารประเมิน"
            value={`${formatNumber(summary.pending_assessments)} รายการ`}
            hint="รายการที่ยังไม่มีค่าประเมิน"
          />
        </dl>
      </section>

      <Section
        title="สรุปรายหมวด"
        description={
          editable
            ? 'กด เพิ่มรายการ ได้เลยจากแถวของหมวด กดชื่อหมวดเพื่อดูรายการ คะแนนคำนวณสดจากรายการ'
            : 'กดชื่อหมวดเพื่อดูรายการ คะแนนคำนวณสดจากรายการ'
        }
      >
        <div className="space-y-3">
          {!editable ? (
            <Notice>
              {lock && EDITABLE_STATUSES.includes(submission.status)
                ? lock
                : 'ใบอยู่ในสถานะที่แก้รายการไม่ได้ (แก้ได้เฉพาะตอนเป็นร่างหรือถูกตีกลับ)'}
            </Notice>
          ) : null}
          <ul className="space-y-3">
            {form.categories.map((category) => {
              const categorySections = sections.filter((s) => s.category.id === category.id);
              const entriesInCategory = submission.entries.filter((entry) =>
                categorySections.some((s) => s.section.id === items.get(entry.item_id)?.section_id)
              );
              const score = summary.categories.find((c) => c.category_id === category.id);
              const capped = score?.capped_score ?? 0;
              const frozen = totals?.categories.find((c) => c.category_id === category.id)?.capped_score;
              // a category whose rubric has nothing turned on for this round gets no add button
              const canAdd = editable && categorySections.some((s) => s.section.items.some((item) => item.is_active));
              const pendingInCategory = entriesInCategory.filter((entry) => !entry.confirmed_by_owner).length;
              return (
                <SheetCategory
                  key={category.id}
                  code={category.code}
                  name={category.name_th}
                  count={entriesInCategory.length}
                  pending={pendingInCategory}
                  score={formatScore(capped)}
                  cap={formatNumber(category.cap)}
                  share={category.cap > 0 ? capped / category.cap : 0}
                  note={
                    score && score.raw_score !== score.capped_score
                      ? `ตัดเพดานจาก ${formatScore(score.raw_score)}`
                      : undefined
                  }
                  addForm={
                    canAdd ? (
                      <div className="space-y-3">
                        {!isOwner ? (
                          <p className="text-xs text-ink-muted">
                            กรอกแทนอาจารย์ได้ รายการที่กรอกแทนต้องให้อาจารย์ยืนยันก่อนนับเป็นข้อมูลจริง
                          </p>
                        ) : null}
                        <ActionForm
                          action={createEntry.bind(null, id)}
                          submitLabel={
                            <>
                              <Plus aria-hidden size={16} strokeWidth={2} />
                              เพิ่มรายการ
                            </>
                          }
                          resetOnSuccess
                        >
                          <EntryFields
                            key={`${category.id}-${submission.entries.length}`}
                            form={form}
                            categoryId={category.id}
                            publications={myPublications}
                            offerings={freeOfferings}
                            offeringYear={round?.academic_year}
                          />
                        </ActionForm>
                      </div>
                    ) : undefined
                  }
                >
                  {frozen !== undefined ? (
                    <p className="text-xs text-ink-muted">ยอดที่ระบบ freeze ไว้ตอนส่ง: {formatScore(frozen)}</p>
                  ) : null}
                  {entriesInCategory.length === 0 ? (
                    <EmptyNote>
                      {canAdd
                        ? 'ยังไม่มีรายการในหมวดนี้ กด เพิ่มรายการ ด้านบนเพื่อเริ่ม'
                        : editable
                          ? 'เกณฑ์รอบนี้ไม่มีรายการให้เลือกในหมวดนี้'
                          : 'ยังไม่มีรายการในหมวดนี้'}
                    </EmptyNote>
                  ) : (
                    <ul className="space-y-3">
                      {entriesInCategory.map((entry) => {
                        const item = items.get(entry.item_id);
                        const section = categorySections.find((s) => s.section.id === item?.section_id)?.section;
                        const files = evidenceOf.get(entry.id);
                        const given = assessmentsOf.get(entry.id);
                        return (
                          <li
                            key={entry.id}
                            className={`rounded-xl border p-4 transition-colors duration-150 ${
                              entry.confirmed_by_owner
                                ? 'border-line-soft bg-surface-alt/50 hover:border-line'
                                : 'border-amber-300/70 bg-amber-50/40'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                              <div className="min-w-0 flex-1 basis-60">
                                <p className="text-xs text-ink-muted">
                                  {section?.code} {section?.name_th}
                                </p>
                                <p className="mt-0.5 font-semibold text-ink">
                                  {item?.label_th ?? `item #${entry.item_id}`}
                                </p>
                                {!entry.confirmed_by_owner ? (
                                  <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2 py-0.5 text-xs font-medium text-amber-900">
                                    <Hourglass aria-hidden size={12} strokeWidth={1.75} />
                                    รอยืนยันจากอาจารย์
                                  </p>
                                ) : null}
                                <p className="mt-1 text-sm text-ink-muted">
                                  {[
                                    entry.title,
                                    entry.course_code &&
                                      `วิชา ${entry.course_code}${entry.section_no ? ` (${entry.section_no})` : ''}`,
                                    entry.student_count !== null && `นศ. ${entry.student_count} คน`,
                                    `${formatNumber(entry.quantity)} ${item ? UNIT_LABEL[item.unit] : ''}`,
                                    entry.participation_pct !== 100 &&
                                      `มีส่วนร่วม ${formatNumber(entry.participation_pct)}%`,
                                    entry.credits !== null && `หน่วยกิตสอน ${formatNumber(entry.credits)}`,
                                    detailsText(entry),
                                    entry.data_source !== 'manual' && DATA_SOURCE_LABEL[entry.data_source],
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                                {entry.publication_id && linked.get(entry.publication_id) ? (
                                  <p className="mt-1 text-xs text-ink-muted">
                                    ผลงานที่ผูก:{' '}
                                    <Link href={`/manage/publications/${entry.publication_id}`} className={linkClass}>
                                      {linked.get(entry.publication_id)?.title}
                                    </Link>
                                  </p>
                                ) : null}
                                {entry.teaching_offering_id && offeringById.get(entry.teaching_offering_id) ? (
                                  <p className="mt-1 text-xs text-ink-muted">
                                    รายวิชาที่ผูก:{' '}
                                    {checking ? (
                                      // the checker reads the course here; the owner's course list is not theirs to open
                                      <span className="text-ink">
                                        {offeringLabel(offeringById.get(entry.teaching_offering_id)!)}
                                      </span>
                                    ) : (
                                      <Link href="/manage/teaching-offerings" className={linkClass}>
                                        {offeringLabel(offeringById.get(entry.teaching_offering_id)!)}
                                      </Link>
                                    )}
                                  </p>
                                ) : null}
                                {entry.note ? (
                                  <p className="mt-1 text-xs text-ink-muted">หมายเหตุ: {entry.note}</p>
                                ) : null}
                              </div>
                              <div className="text-right">
                                <p className="text-xl font-semibold text-ink tabular-nums">{formatScore(entry.score)}</p>
                                <p className="text-xs text-ink-muted">
                                  {entry.weight_applied !== null
                                    ? `น้ำหนัก ${formatNumber(entry.weight_applied)}`
                                    : item?.weight_mode === 'ranged'
                                      ? 'รอ/ตามค่าประเมิน'
                                      : ''}
                                </p>
                              </div>
                            </div>

                            {given?.data && given.data.items.length > 0 ? (
                              <div className="mt-3 rounded-lg bg-surface px-3 py-2 text-xs text-ink-muted">
                                ค่าประเมิน:{' '}
                                {given.data.items
                                  .map(
                                    (a) =>
                                      `${lecturerName.get(a.assessor_id) ?? 'ผู้ประเมิน'} (${POSITION_LABEL[a.position_used]}) ${formatNumber(a.value_given)}`
                                  )
                                  .join(' · ')}
                              </div>
                            ) : null}

                            <div className="mt-3 border-t border-line-soft pt-3">
                              <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                                <Paperclip aria-hidden size={14} strokeWidth={1.75} />
                                ไฟล์หลักฐาน
                              </p>
                              {files?.error ? (
                                <p className="text-xs text-brand">{files.error}</p>
                              ) : files?.data?.items.length ? (
                                <ul className="mb-3 flex flex-wrap gap-2 text-sm">
                                  {files.data.items.map((file) => (
                                    <li
                                      key={file.id}
                                      className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-line bg-surface py-1 pr-1 pl-2.5"
                                    >
                                      <FileText aria-hidden size={15} strokeWidth={1.75} className="shrink-0 text-ink-muted" />
                                      {file.status === 'uploaded' ? (
                                        <a href={`/manage/evidence/${file.id}`} className={`${linkClass} truncate`}>
                                          {file.file_name}
                                        </a>
                                      ) : (
                                        <span className="truncate text-ink-muted">{file.file_name}</span>
                                      )}
                                      <span className="shrink-0 text-xs text-ink-muted">
                                        {[file.label, formatBytes(file.size_bytes)].filter(Boolean).join(' · ')}
                                      </span>
                                      {file.status === 'pending' ? <Badge>ยังอัปโหลดไม่เสร็จ</Badge> : null}
                                      {editable ? (
                                        <ActionForm
                                          inline
                                          variant="danger"
                                          submitLabel={<X aria-label={`ลบไฟล์ ${file.file_name}`} size={14} strokeWidth={2} />}
                                          confirmText={`ลบไฟล์ ${file.file_name}?`}
                                          action={deleteEvidence.bind(null, file.id)}
                                        />
                                      ) : null}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="mb-2 text-xs text-ink-muted">ยังไม่มีไฟล์</p>
                              )}
                              {editable ? (
                                <FileUpload
                                  withLabel
                                  accept="application/pdf,image/jpeg,image/png"
                                  start={startEvidenceUpload.bind(null, entry.id)}
                                  finish={finishEvidenceUpload}
                                  submitLabel="แนบไฟล์"
                                />
                              ) : null}
                            </div>

                            {checking ? <ReviewMark sheetId={id} entryId={entry.id} /> : null}

                            {(isOwner && !entry.confirmed_by_owner && EDITABLE_STATUSES.includes(submission.status) && !lock) ||
                            editable ? (
                              <div className="mt-3 flex flex-wrap items-start gap-3 border-t border-line-soft pt-3">
                                {isOwner && !entry.confirmed_by_owner && EDITABLE_STATUSES.includes(submission.status) && !lock ? (
                                  <ActionForm
                                    inline
                                    submitLabel={
                                      <>
                                        <Check aria-hidden size={16} strokeWidth={2} />
                                        ยืนยันรายการนี้
                                      </>
                                    }
                                    action={confirmEntry.bind(null, entry.id)}
                                  />
                                ) : null}
                                {editable ? (
                                  <>
                                    <FormDialog
                                      key={entry.updated_at}
                                      triggerClassName="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-ink-muted transition-colors hover:text-brand"
                                      triggerLabel={
                                        <>
                                          <Pencil aria-hidden size={14} strokeWidth={1.75} />
                                          แก้ไขรายการ
                                        </>
                                      }
                                      mark={category.code}
                                      title="แก้ไขรายการ"
                                      subtitle={`${section?.code ?? ''} ${section?.name_th ?? ''} · ${item?.label_th ?? `item #${entry.item_id}`}`}
                                    >
                                      <ActionForm action={updateEntry.bind(null, entry.id)} submitLabel="บันทึกการแก้ไข">
                                        <EntryFields
                                          form={form}
                                          entry={entry}
                                          publications={myPublications}
                                          offerings={offeringsFor(entry)}
                                          offeringYear={round?.academic_year}
                                        />
                                      </ActionForm>
                                    </FormDialog>
                                    <div className="ml-auto">
                                      <ActionForm
                                        inline
                                        variant="danger"
                                        submitLabel={
                                          <>
                                            <Trash2 aria-hidden size={15} strokeWidth={1.75} />
                                            ลบรายการ
                                          </>
                                        }
                                        confirmText="ลบรายการนี้ รวมไฟล์แนบ?"
                                        action={deleteEntry.bind(null, entry.id)}
                                      />
                                    </div>
                                  </>
                                ) : null}
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </SheetCategory>
              );
            })}
          </ul>
        </div>
      </Section>

      <Section title="การส่งและการอนุมัติ" description="ใบเดินจากเจ้าของ ไปผู้ตรวจ หัวหน้าสาขา แล้วส่งต่อคณะ">
        <div className="space-y-6">
          {isOwner && submission.status === 'submitted' && !ownerLockReason(round, 'submitted') ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-alt p-4">
              <p className="flex items-start gap-2.5 text-sm text-ink">
                <Hourglass aria-hidden size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-sky-700" />
                ใบนี้ส่งแล้ว ยังไม่มีใครรับเรื่อง ถ้าอยากแก้รายการ ถอนใบกลับมาแก้ได้
              </p>
              <ActionForm
                inline
                variant="secondary"
                submitLabel={
                  <>
                    <Undo2 aria-hidden size={15} strokeWidth={1.75} />
                    ถอนใบกลับมาแก้ไข
                  </>
                }
                confirmText="ถอนใบกลับมาแก้ไข? ต้องส่งใหม่อีกครั้งหลังแก้เสร็จ"
                action={withdrawSubmission.bind(null, id)}
              />
            </div>
          ) : null}

          {step && roundClosed ? (
            <Notice>รอบประเมินนี้ปิดแล้ว ใบนี้ดูได้อย่างเดียว</Notice>
          ) : step && step.role === 'performer' && lock && signs ? (
            <Notice>{lock}</Notice>
          ) : step && !signs ? (
            <p className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-alt px-4 py-3 text-sm text-ink">
              <Hourglass aria-hidden size={18} strokeWidth={1.75} className="shrink-0 text-ink-muted" />
              <span>
                ขั้นถัดไป: รอ <strong className="font-semibold">{SIGNER_ROLE_LABEL[step.role]}</strong> ลงนาม
              </span>
            </p>
          ) : step && step.role === 'performer' ? (
            <div className="grid overflow-hidden rounded-2xl border border-line bg-surface md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div className="border-b border-line-soft bg-surface-alt/60 p-5 md:border-r md:border-b-0 sm:p-6">
                <h3 className="text-sm font-semibold text-ink">ก่อนส่ง ดูอีกรอบ</h3>
                <ul className="mt-4 space-y-3">
                  {checks.map((check) => (
                    <li key={check.text} className="flex items-start gap-2.5 text-sm">
                      {check.ok ? (
                        <CircleCheck aria-hidden size={18} strokeWidth={1.75} className="mt-px shrink-0 text-emerald-600" />
                      ) : (
                        <CircleAlert aria-hidden size={18} strokeWidth={1.75} className="mt-px shrink-0 text-amber-600" />
                      )}
                      <span className={check.ok ? 'text-ink' : 'text-amber-900'}>
                        <span className="sr-only">{check.ok ? 'ครบ: ' : 'ยังไม่ครบ: '}</span>
                        {check.text}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs text-ink-muted">ข้อที่ยังไม่ครบไม่กันการส่ง ผู้ตรวจจะเห็นใบตามนี้</p>
              </div>
              <div className="p-5 sm:p-6">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Send aria-hidden size={16} strokeWidth={1.75} className="text-brand" />
                  ส่งให้ผู้ตรวจ
                </h3>
                <p className="mt-1 text-xs text-ink-muted">
                  ส่งแล้วแก้รายการไม่ได้ จนกว่าจะถอนใบกลับหรือถูกตีกลับ
                </p>
                {submission.status === 'returned' && lastReturn?.comment ? (
                  <div className="mt-4 rounded-lg border border-red-600/15 bg-red-50/60 px-3 py-2.5 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
                      <Undo2 aria-hidden size={14} strokeWidth={1.75} />
                      เหตุผลที่ถูกตีกลับ
                    </p>
                    <p className="mt-1 text-ink">{lastReturn.comment}</p>
                  </div>
                ) : null}
                <ActionForm
                  action={signSubmission.bind(null, id, 'approved')}
                  submitLabel={
                    <>
                      <Send aria-hidden size={16} strokeWidth={1.75} />
                      {step.approve}
                    </>
                  }
                  large
                  className="mt-4 space-y-4"
                >
                  <Field label="ข้อความถึงผู้ตรวจ (ไม่บังคับ)">
                    <textarea name="comment" rows={3} maxLength={2000} className={inputClass} />
                  </Field>
                </ActionForm>
              </div>
            </div>
          ) : step ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-emerald-600/20 bg-emerald-50/40 p-5">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                  <CircleCheck aria-hidden size={18} strokeWidth={1.75} className="text-emerald-600" />
                  รับรองใบนี้
                </h3>
                <p className="mt-1 text-xs text-ink-muted">ลงนามในฐานะ {SIGNER_ROLE_LABEL[step.role]}</p>
                <ApproveGate sheetId={id}>
                <ActionForm
                  action={signSubmission.bind(null, id, 'approved')}
                  submitLabel={
                    <>
                      <Check aria-hidden size={16} strokeWidth={2} />
                      {step.approve}
                    </>
                  }
                  large
                  className="mt-4 space-y-4"
                >
                  <Field label="หมายเหตุ (ไม่บังคับ)">
                    <textarea name="comment" rows={2} maxLength={2000} className={inputClass} />
                  </Field>
                </ActionForm>
                </ApproveGate>
              </div>
              {step.canReturn ? (
                <div className="rounded-2xl border border-red-600/15 bg-red-50/40 p-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-red-800">
                    <Undo2 aria-hidden size={18} strokeWidth={1.75} className="text-red-600" />
                    ตีกลับให้เจ้าของแก้
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted">เจ้าของจะเห็นเหตุผลนี้ตอนแก้ใบ</p>
                  <ActionForm
                    action={signSubmission.bind(null, id, 'returned')}
                    submitLabel={
                      <>
                        <Undo2 aria-hidden size={16} strokeWidth={1.75} />
                        ตีกลับ
                      </>
                    }
                    variant="danger"
                    large
                    className="mt-4 space-y-4"
                  >
                    <Field label="เหตุผล *">
                      <textarea name="comment" rows={2} required maxLength={2000} className={inputClass} />
                    </Field>
                    <FillReturnNotes
                      sheetId={id}
                      lines={submission.entries.map((entry) => ({
                        id: entry.id,
                        label: [items.get(entry.item_id)?.label_th ?? `ข้อ ${entry.item_id}`, entry.title]
                          .filter(Boolean)
                          .join(' · '),
                      }))}
                    />
                  </ActionForm>
                </div>
              ) : null}
            </div>
          ) : (
            <Notice tone={submission.status === 'sent_to_faculty' ? 'success' : undefined}>
              {submission.status === 'sent_to_faculty'
                ? 'ใบนี้ส่งต่อคณะแล้ว ไม่มีขั้นตอนต่อ'
                : 'ใบนี้อยู่ในขั้นตอนเดิมที่ยกเลิกไปแล้ว ไม่มีขั้นตอนต่อ'}
            </Notice>
          )}

          <div>
            <h3 className="mb-4 text-sm font-semibold text-ink">ประวัติ</h3>
            <ol className="relative space-y-5 before:absolute before:top-3 before:bottom-3 before:left-[13px] before:w-px before:bg-line">
              <TimelineItem
                icon={<PencilLine aria-hidden size={14} strokeWidth={1.75} />}
                tone="bg-surface-alt text-ink-muted ring-line"
                title={<>สร้างใบ</>}
                meta={formatDateTime(submission.created_at)}
              />
              {approvals.items.map((approval) => {
                const returned = approval.decision === 'returned';
                return (
                  <TimelineItem
                    key={approval.id}
                    icon={
                      returned ? (
                        <Undo2 aria-hidden size={14} strokeWidth={1.75} />
                      ) : approval.role === 'performer' ? (
                        <Send aria-hidden size={14} strokeWidth={1.75} />
                      ) : (
                        <Check aria-hidden size={14} strokeWidth={2} />
                      )
                    }
                    tone={
                      returned
                        ? 'bg-red-50 text-red-700 ring-red-600/20'
                        : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    }
                    title={
                      <>
                        <span className="font-semibold text-ink">
                          {lecturerName.get(approval.signer_id) ?? approval.signer_id}
                        </span>{' '}
                        <span className="text-ink-muted">
                          {returned
                            ? approval.role === 'performer'
                              ? 'ถอนใบกลับมาแก้'
                              : 'ตีกลับ'
                            : approval.role === 'performer'
                              ? 'ส่งใบ'
                              : 'รับรอง'}{' '}
                          ในฐานะ{SIGNER_ROLE_LABEL[approval.role]}
                        </span>
                      </>
                    }
                    meta={formatDateTime(approval.signed_at)}
                    comment={approval.comment}
                  />
                );
              })}
            </ol>
          </div>
        </div>
      </Section>

      <p className="text-xs text-ink-muted">ยังไม่มีไฟล์ PDF ของใบ (backend ตอบ 501)</p>
    </div>
  );
}

/** One figure of the overview card; `ok` colours the value green when met and amber when not */
function Fact({ label, value, hint, ok }: { label: string; value: string; hint?: string; ok?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd
        className={`mt-1 text-lg font-semibold tabular-nums ${
          ok === undefined ? 'text-ink' : ok ? 'text-emerald-700' : 'text-amber-800'
        }`}
      >
        {value}
      </dd>
      {hint ? <dd className="text-xs text-ink-muted">{hint}</dd> : null}
    </div>
  );
}

/** A dot on the history line: an icon in a small circle, what happened, when, and any comment */
function TimelineItem({
  icon,
  tone,
  title,
  meta,
  comment,
}: {
  icon: ReactNode;
  tone: string;
  title: ReactNode;
  meta: string;
  comment?: string | null;
}) {
  return (
    <li className="relative flex gap-3">
      <span className={`relative grid size-7 shrink-0 place-items-center rounded-full ring-1 ring-inset ${tone}`}>
        {icon}
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="text-sm">{title}</p>
        <p className="text-xs text-ink-muted tabular-nums">{meta}</p>
        {comment ? (
          <p className="mt-2 rounded-lg border border-line-soft bg-surface-alt px-3 py-2 text-sm text-ink">{comment}</p>
        ) : null}
      </div>
    </li>
  );
}
