import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  confirmEntry,
  createEntry,
  deleteEntry,
  deleteEvidence,
  deleteSubmission,
  finishEvidenceUpload,
  signSubmission,
  withdrawSubmission,
  startEvidenceUpload,
  updateEntry,
} from '@/app/manage/actions/workload';
import { ActionForm } from '@/components/manage/action-form';
import { EntryFields } from '@/components/manage/entry-fields';
import { FileUpload } from '@/components/manage/file-upload';
import {
  Badge,
  EmptyNote,
  Field,
  Notice,
  PageHeader,
  Section,
  Stat,
  StatusBadge,
  Table,
  Td,
  inputClass,
  linkClass,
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
  if (step?.role === 'reviewer' && me) {
    const myAssignments = canReview(me) ? await settle(listMyReviewAssignments()) : null;
    const assignedToMe = !!myAssignments?.data?.items.some(
      (item) => item.round_id === submission.round_id && item.reviewee_id === submission.lecturer_id
    );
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
  const editable = (isOwner || staffDrafts) && EDITABLE_STATUSES.includes(submission.status);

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

  return (
    <div className="space-y-6">
      <PageHeader
        title={`ใบภาระงาน: ${owner?.name_th ?? 'อาจารย์'}`}
        description={`${round?.name_th ?? ''} · เกณฑ์ ${form.code} · ${RANK_LABEL[submission.rank_snapshot]}`}
        back={{ href: '/manage/submissions', label: 'ใบภาระงาน' }}
        actions={
          <>
            <StatusBadge status={submission.status} />
            {isOwner && submission.status === 'draft' ? (
              <ActionForm
                inline
                variant="danger"
                submitLabel="ลบใบ"
                confirmText="ลบใบภาระงานนี้ทั้งใบ รวมรายการและไฟล์แนบ?"
                action={deleteSubmission.bind(null, id)}
              />
            ) : null}
          </>
        }
      />

      {!me ? (
        <Notice tone="error">
          ยังไม่ได้เลือกผู้ใช้งาน ทำได้แค่ดู <Link href="/manage/switch-user" className={linkClass}>เลือกผู้ใช้</Link>
        </Notice>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="คะแนนหลังตัดเพดาน"
          value={formatScore(summary.capped_total)}
          hint={`จากคะแนนดิบ ${formatScore(summary.raw_total)} · เพดาน ${formatNumber(summary.overall_cap)}`}
        />
        <Stat
          label="เกณฑ์ขั้นต่ำ"
          value={summary.meets_min_required ? 'ผ่าน' : 'ยังไม่ผ่าน'}
          hint={`ต้องได้อย่างน้อย ${formatNumber(summary.min_required)}`}
        />
        <Stat
          label="หน่วยกิตสอน"
          value={formatNumber(summary.teaching_credits)}
          hint={summary.meets_min_teaching_credits ? 'ครบขั้นต่ำแล้ว' : `ต้องมีอย่างน้อย ${formatNumber(summary.min_teaching_credits)}`}
        />
        <Stat label="รอผู้บริหารประเมิน" value={summary.pending_assessments} hint="รายการที่ยังไม่มีค่าประเมิน" />
      </div>

      <Section
        title="สรุปรายหมวด"
        description="แตะแถวเพื่อดูรายการของหมวดนั้น คะแนนคำนวณสดจากรายการ"
      >
        <div className="space-y-3">
      {!editable ? (
        <Notice>ใบอยู่ในสถานะที่แก้รายการไม่ได้ (แก้ได้เฉพาะตอนเป็นร่างหรือถูกตีกลับ)</Notice>
      ) : null}
      {form.categories.map((category) => {
        const categorySections = sections.filter((s) => s.category.id === category.id);
        const entriesInCategory = submission.entries.filter((entry) =>
          categorySections.some((s) => s.section.id === items.get(entry.item_id)?.section_id)
        );
        const score = summary.categories.find((c) => c.category_id === category.id);
        const frozen = totals?.categories.find((c) => c.category_id === category.id)?.capped_score;
        const pendingInCategory = entriesInCategory.filter((entry) => !entry.confirmed_by_owner).length;
        return (
          <details key={category.id} className="group rounded-lg border border-line bg-surface">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <span aria-hidden className="text-ink-muted transition-transform group-open:rotate-90">▸</span>
              <span className="min-w-0 flex-1 basis-48">
                <span className="block font-semibold text-ink">
                  หมวด {category.code} {category.name_th}
                </span>
                <span className="block text-xs text-ink-muted">
                  {entriesInCategory.length === 0 ? 'ยังไม่มีรายการ' : `${entriesInCategory.length} รายการ`}
                  {pendingInCategory > 0 ? (
                    <span className="ml-3 inline-flex items-center gap-1.5 text-amber-800">
                      <span aria-hidden className="h-2 w-2 rounded-full bg-amber-500" />
                      รอยืนยัน {pendingInCategory}
                    </span>
                  ) : null}
                </span>
              </span>
              <span className="text-right">
                <span className="block text-lg font-bold tabular-nums text-ink">
                  {formatScore(score?.capped_score ?? 0)}
                  <span className="text-sm font-normal text-ink-muted"> / {formatNumber(category.cap)}</span>
                </span>
                {score && score.raw_score !== score.capped_score ? (
                  <span className="block text-xs text-ink-muted">ตัดเพดานจาก {formatScore(score.raw_score)}</span>
                ) : null}
              </span>
            </summary>
            <div className="space-y-4 border-t border-line-soft p-4">
              {frozen !== undefined ? (
                <p className="text-xs text-ink-muted">ยอดที่ระบบ freeze ไว้ตอนส่ง: {formatScore(frozen)}</p>
              ) : null}
            {editable ? (
              <details className="group rounded-lg border border-line-soft">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-brand">
                  <span className="text-lg leading-none group-open:hidden">+</span>
                  <span className="hidden text-lg leading-none group-open:inline">−</span>
                  เพิ่มรายการในหมวด {category.code} {category.name_th}
                </summary>
                <div className="space-y-3 border-t border-line-soft p-4">
                  {!isOwner ? (
                    <p className="text-xs text-ink-muted">
                      กรอกแทนอาจารย์ได้ รายการที่กรอกแทนต้องให้อาจารย์ยืนยันก่อนนับเป็นข้อมูลจริง
                    </p>
                  ) : null}
                  <ActionForm action={createEntry.bind(null, id)} submitLabel="เพิ่มรายการ" resetOnSuccess>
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
              </details>
            ) : null}
            {entriesInCategory.length === 0 ? (
              <EmptyNote>ยังไม่มีรายการในหมวดนี้</EmptyNote>
            ) : (
              <ul className="space-y-3">
                {entriesInCategory.map((entry) => {
                  const item = items.get(entry.item_id);
                  const section = categorySections.find((s) => s.section.id === item?.section_id)?.section;
                  const files = evidenceOf.get(entry.id);
                  const given = assessmentsOf.get(entry.id);
                  return (
                    <li key={entry.id} className="rounded-lg border border-line p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-ink-muted">
                            {section?.code} {section?.name_th}
                          </p>
                          <p className="font-semibold text-ink">
                            {item?.label_th ?? `item #${entry.item_id}`}
                            {!entry.confirmed_by_owner ? (
                              <Badge className="ml-2 border-amber-200 bg-amber-50 text-amber-800">
                                รอยืนยันจากอาจารย์
                              </Badge>
                            ) : null}
                          </p>
                          <p className="mt-1 text-sm text-ink-muted">
                            {[
                              entry.title,
                              entry.course_code && `วิชา ${entry.course_code}${entry.section_no ? ` (${entry.section_no})` : ''}`,
                              entry.student_count !== null && `นศ. ${entry.student_count} คน`,
                              `${formatNumber(entry.quantity)} ${item ? UNIT_LABEL[item.unit] : ''}`,
                              entry.participation_pct !== 100 && `มีส่วนร่วม ${formatNumber(entry.participation_pct)}%`,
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
                              การเปิดสอนที่ผูก:{' '}
                              <Link href="/manage/teaching-offerings" className={linkClass}>
                                {offeringLabel(offeringById.get(entry.teaching_offering_id)!)}
                              </Link>
                            </p>
                          ) : null}
                          {entry.note ? <p className="mt-1 text-xs text-ink-muted">หมายเหตุ: {entry.note}</p> : null}
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold text-ink">{formatScore(entry.score)}</p>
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
                        <div className="mt-3 rounded-lg bg-surface-alt px-3 py-2 text-xs text-ink-muted">
                          ค่าประเมิน:{' '}
                          {given.data.items
                            .map((a) => `${lecturerName.get(a.assessor_id) ?? 'ผู้ประเมิน'} (${POSITION_LABEL[a.position_used]}) ${formatNumber(a.value_given)}`)
                            .join(' · ')}
                        </div>
                      ) : null}

                      <div className="mt-3 border-t border-line-soft pt-3">
                        <p className="mb-2 text-xs font-semibold text-ink-muted">ไฟล์หลักฐาน</p>
                        {files?.error ? (
                          <p className="text-xs text-brand">{files.error}</p>
                        ) : files?.data?.items.length ? (
                          <ul className="mb-2 space-y-1 text-sm">
                            {files.data.items.map((file) => (
                              <li key={file.id} className="flex flex-wrap items-center gap-2">
                                {file.status === 'uploaded' ? (
                                  <a href={`/manage/evidence/${file.id}`} className={linkClass}>{file.file_name}</a>
                                ) : (
                                  <span className="text-ink-muted">{file.file_name}</span>
                                )}
                                <span className="text-xs text-ink-muted">
                                  {[file.label, formatBytes(file.size_bytes)].filter(Boolean).join(' · ')}
                                </span>
                                {file.status === 'pending' ? <Badge>ยังอัปโหลดไม่เสร็จ</Badge> : null}
                                {editable ? (
                                  <ActionForm
                                    inline
                                    variant="danger"
                                    submitLabel="ลบ"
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

                      {isOwner &&
                      !entry.confirmed_by_owner &&
                      EDITABLE_STATUSES.includes(submission.status) ? (
                        <div className="mt-3 border-t border-line-soft pt-3">
                          <ActionForm
                            inline
                            submitLabel="ยืนยันรายการนี้"
                            action={confirmEntry.bind(null, entry.id)}
                          />
                        </div>
                      ) : null}

                      {editable ? (
                        <details className="mt-3 border-t border-line-soft pt-3">
                          <summary className="cursor-pointer text-sm font-semibold text-brand">แก้ไข / ลบรายการ</summary>
                          <div className="mt-3 space-y-3">
                            <ActionForm action={updateEntry.bind(null, entry.id)} variant="secondary">
                              <EntryFields
                                form={form}
                                entry={entry}
                                publications={myPublications}
                                offerings={offeringsFor(entry)}
                                offeringYear={round?.academic_year}
                              />
                            </ActionForm>
                            <ActionForm
                              inline
                              variant="danger"
                              submitLabel="ลบรายการ"
                              confirmText="ลบรายการนี้ รวมไฟล์แนบ?"
                              action={deleteEntry.bind(null, entry.id)}
                            />
                          </div>
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            </div>
          </details>
        );
      })}
        </div>
      </Section>

      <Section
        title="การส่งและการอนุมัติ"
        description="ขั้นถัดไปมาจากสถานะของใบ: เจ้าของส่ง, เจ้าหน้าที่รับเรื่อง, หัวหน้าและกรรมการของสาขาลงนาม"
      >
        {isOwner && submission.status === 'submitted' && !roundClosed ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-soft bg-surface-alt p-4">
            <p className="text-sm text-ink">
              ใบนี้ส่งแล้ว ยังไม่มีใครรับเรื่อง ถ้าอยากแก้รายการ ถอนใบกลับมาแก้ได้
            </p>
            <ActionForm
              inline
              variant="secondary"
              submitLabel="ถอนใบกลับมาแก้ไข"
              confirmText="ถอนใบกลับมาแก้ไข? ต้องส่งใหม่อีกครั้งหลังแก้เสร็จ"
              action={withdrawSubmission.bind(null, id)}
            />
          </div>
        ) : null}
        {step && roundClosed ? (
          <Notice>รอบประเมินนี้ปิดแล้ว ใบนี้ดูได้อย่างเดียว</Notice>
        ) : step && !signs ? (
          <Notice>
            ขั้นถัดไป: รอ <strong>{SIGNER_ROLE_LABEL[step.role]}</strong> ลงนาม
          </Notice>
        ) : step ? (
          <div className="mb-5 grid gap-4 rounded-lg border border-line-soft bg-surface-alt p-4 lg:grid-cols-2">
            <div>
              <p className="text-sm text-ink">
                ขั้นถัดไป: <strong>{SIGNER_ROLE_LABEL[step.role]}</strong> (คุณ)
              </p>
              <ActionForm
                action={signSubmission.bind(null, id, 'approved')}
                submitLabel={step.approve}
                className="mt-3 space-y-3"
              >
                <Field label="หมายเหตุ (ไม่บังคับ)">
                  <input name="comment" maxLength={2000} className={inputClass} />
                </Field>
              </ActionForm>
            </div>
            {step.canReturn ? (
              <div>
                <p className="text-sm text-ink">ตีกลับให้เจ้าของแก้ไข</p>
                <ActionForm
                  action={signSubmission.bind(null, id, 'returned')}
                  submitLabel="ตีกลับ"
                  variant="danger"
                  className="mt-3 space-y-3"
                >
                  <Field label="เหตุผล *">
                    <input name="comment" required maxLength={2000} className={inputClass} />
                  </Field>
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
        {approvals.items.length === 0 ? (
          <EmptyNote>ยังไม่มีประวัติ</EmptyNote>
        ) : (
          <Table head={['เวลา', 'ผู้ลงนาม', 'บทบาท', 'ผล', 'หมายเหตุ']}>
            {approvals.items.map((approval) => (
              <tr key={approval.id}>
                <Td>{formatDateTime(approval.signed_at)}</Td>
                <Td>{lecturerName.get(approval.signer_id) ?? approval.signer_id}</Td>
                <Td>{SIGNER_ROLE_LABEL[approval.role]}</Td>
                <Td>
                  {approval.decision === 'approved' ? (
                    <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">ผ่าน</Badge>
                  ) : (
                    <Badge className="border-brand/30 bg-brand-soft text-brand">ตีกลับ</Badge>
                  )}
                </Td>
                <Td>{approval.comment ?? '–'}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <p className="text-xs text-ink-muted">
        ยังไม่มีไฟล์ PDF ของใบ (backend ตอบ 501) · สร้างเมื่อ {formatDateTime(submission.created_at)}
        {submission.submitted_at ? ` · ส่งเมื่อ ${formatDateTime(submission.submitted_at)}` : ''}
      </p>
    </div>
  );
}
