/**
 * Shapes of the FastAPI backend (`backend/app/v2/dtos`). Numbers that are `numeric` in
 * the database arrive as JSON numbers; ids of workload rows are UUID strings.
 */

// --- envelopes ---------------------------------------------------------------------

export interface PageResponse<T> {
  items: T[];
  meta: { total: number; limit: number; offset: number };
}

export interface ListResponse<T> {
  items: T[];
  meta: { count: number };
}

export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  errors?: { field: string; message: string }[];
}

// --- enums -------------------------------------------------------------------------

export type AcademicRank = 'lecturer' | 'asst_prof' | 'assoc_prof' | 'prof';
export type PositionCode =
  | 'dean'
  | 'vice_dean'
  | 'asst_dean'
  | 'exec_committee'
  | 'dept_chair'
  | 'dept_deputy'
  | 'dept_secretary'
  | 'dept_committee';
export type SubmissionStatus =
  | 'draft'
  | 'submitted'
  | 'assessing'
  | 'dept_review'
  | 'returned'
  | 'dept_approved'
  | 'sent_to_faculty';
export type SignerRole = 'performer' | 'receiver' | 'reviewer' | 'dept_chair' | 'dept_committee';
export type ApprovalDecision = 'approved' | 'returned';
export type WeightMode = 'fixed' | 'ranged';
export type RangeBasis = 'weight' | 'points';
export type AssessmentAgg = 'none' | 'single' | 'average';
export type QuantityUnit = 'credit' | 'topic' | 'course' | 'hour' | 'person' | 'term';
export type DataSource = 'manual' | 'registrar' | 'registrar_edited';
export type EvidenceStatus = 'pending' | 'uploaded';

// --- lecturer profile --------------------------------------------------------------

export interface Lecturer {
  lecturer_id: string;
  name_th: string;
  name_en: string | null;
  rank: string | null;
  department_id: number | null;
  profile_image_url: string | null;
  office: string | null;
  phone: string | null;
  phone_extension: string | null;
  email: string;
  is_active: boolean;
  /** 'staff' is a department staff account (เจ้าหน้าที่, #399), not a lecturer */
  kind?: AccountKind;
  created_at: string | null;
  updated_at: string | null;
}

export type AccountKind = 'lecturer' | 'staff';

export interface Education {
  education_id: number;
  lecturer_id: string;
  degree: string | null;
  field: string | null;
  institution: string | null;
  country: string | null;
  graduation_year: string | null;
}

export interface ResearchInterest {
  research_interest_id: number;
  name: string;
}

export interface Expertise {
  expertise_id: number;
  description: string;
}

export interface Publication {
  publication_id: number;
  title: string;
  publication_year: number | null;
  venue: string | null;
  volume: string | null;
  pages: string | null;
  doi: string | null;
  citation_text: string | null;
  created_at: string | null;
}

export interface LecturerPublication extends Publication {
  author_order: number | null;
}

export interface PublicationProfile {
  publication_profile_id: number;
  lecturer_id: string;
  provider: string;
  url: string;
}

export interface UploadPresign {
  upload_url: string;
  fields: Record<string, string>;
  object_key: string;
  expires_at: string;
}

export interface FileDownload {
  download_url: string;
  expires_at: string;
}

// --- workload ----------------------------------------------------------------------

export interface Department {
  id: number;
  code: string;
  name_th: string;
  is_active: boolean;
}

export interface DepartmentReportCategoryRow {
  lecturer_id: string;
  name_th: string;
  academic_year: number;
  category_code: string;
  category_name_th: string;
  raw_score: number;
  capped_score: number;
}

export interface DepartmentReportMissingRow {
  lecturer_id: string;
  name_th: string;
  academic_year: number;
}

export interface DepartmentReport {
  department: Department;
  academic_year_from: number;
  academic_year_to: number;
  category_code: string | null;
  lecturer_id: string | null;
  rows: DepartmentReportCategoryRow[];
  missing: DepartmentReportMissingRow[];
}

export interface Position {
  id: string;
  lecturer_id: string;
  position: PositionCode;
  department_id: number | null;
  start_date: string;
  end_date: string | null;
}

export interface FieldSpec {
  type: 'int' | 'number' | 'money' | 'string' | 'enum' | 'date' | 'bool';
  required?: boolean;
  values?: string[];
}

export interface RubricVersion {
  id: number;
  code: string;
  approved_meeting: string | null;
  approved_on: string | null;
  base_points: number;
  overall_cap: number;
  min_required: number;
  min_teaching_credits: number;
  is_active: boolean;
}

export interface RubricCategory {
  id: number;
  version_id: number;
  code: string;
  name_th: string;
  cap: number;
  sort_order: number;
}

export interface RubricSection {
  id: number;
  category_id: number;
  parent_id: number | null;
  code: string;
  name_th: string;
  cap: number | null;
  max_entries: number | null;
  sort_order: number;
}

export interface RubricItem {
  id: number;
  section_id: number;
  label_th: string;
  weight_mode: WeightMode;
  weight: number | null;
  weight_min: number | null;
  weight_max: number | null;
  range_basis: RangeBasis | null;
  assessor_position: PositionCode | null;
  assessment_agg: AssessmentAgg;
  unit: QuantityUnit;
  unit_divisor: number;
  uses_participation: boolean;
  counts_teaching_credit: boolean;
  once_per_round: boolean;
  tier_min: number | null;
  tier_max: number | null;
  field_schema: Record<string, FieldSpec> | null;
  is_active: boolean;
}

export interface RubricFormSection extends RubricSection {
  items: RubricItem[];
  children: RubricFormSection[];
}

export interface RubricFormCategory extends RubricCategory {
  sections: RubricFormSection[];
}

export interface RubricForm extends RubricVersion {
  categories: RubricFormCategory[];
}

export interface EvaluationRound {
  id: number;
  rubric_version_id: number;
  name_th: string;
  period_start: string;
  period_end: string;
  salary_effective_on: string;
  academic_year: number;
  semester: number | null;
  submit_due_at: string | null;
  is_open: boolean;
}

export interface RoundReportRow {
  submission_id: string;
  lecturer_id: string;
  name_th: string;
  department_id: number;
  status: SubmissionStatus;
  teaching_credits: number;
  raw_total: number;
  capped_total: number;
  meets_min_teaching_credits: boolean;
  meets_min_required: boolean;
  /** Per category, from the sheet's lines (draft or submitted), in the rubric's order (V4 #406) */
  categories?: RoundReportCategoryScore[];
}

export interface RoundReportCategoryScore {
  category_id: number;
  code: string;
  name_th: string;
  raw_score: number;
  capped_score: number;
}

export interface RoundReport {
  round: EvaluationRound;
  min_required: number;
  min_teaching_credits: number;
  summary: {
    submissions: number;
    by_status: Partial<Record<SubmissionStatus, number>>;
    meeting_min_required: number;
    average_capped_total: number;
  };
  rows: RoundReportRow[];
}

export interface Submission {
  id: string;
  round_id: number;
  lecturer_id: string;
  status: SubmissionStatus;
  rank_snapshot: AcademicRank;
  department_snapshot: number;
  teaching_credits: number;
  raw_total: number;
  capped_total: number;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Entry {
  id: string;
  submission_id: string;
  item_id: number;
  title: string | null;
  /** The publication this line claims (API v3) */
  publication_id?: number | null;
  /** The teaching offering this line claims (API v3, V4 #354) */
  teaching_offering_id?: string | null;
  course_code: string | null;
  section_no: string | null;
  student_count: number | null;
  data_source: DataSource;
  synced_at: string | null;
  quantity: number;
  participation_pct: number;
  weight_applied: number | null;
  credits: number | null;
  score: number;
  details: Record<string, unknown> | null;
  note: string | null;
  sort_order: number;
  /** Who entered this line: the owner, or staff on their behalf (V4) */
  entered_by: string;
  /** False while a staff-drafted entry is waiting for the owner to confirm it (V4) */
  confirmed_by_owner: boolean;
  created_at: string;
  updated_at: string;
}

/** A course one lecturer taught in one term (V4 #354); `term` is null on offerings converted from older lines */
/** One weekly meeting of a course. weekday: 1 = Monday ... 7 = Sunday; times are "HH:MM" */
export interface ScheduleSlot {
  weekday: number;
  start: string;
  end: string;
  room: string | null;
}

export interface TeachingOffering {
  id: string;
  lecturer_id: string;
  academic_year: number;
  term: number | null;
  course_code: string;
  section_no: string | null;
  title: string | null;
  student_count: number | null;
  credits: number | null;
  /** Weekly slots, weekday then start time; empty when no time was entered */
  schedule: ScheduleSlot[];
  entered_by: string;
  /** False while an offering staff made or changed waits for the owner to confirm it */
  confirmed_by_owner: boolean;
  created_at: string;
  updated_at: string;
}

export interface SubmissionDetail extends Submission {
  entries: Entry[];
}

export interface CategoryScore {
  category_id: number;
  code: string;
  name_th: string;
  cap: number;
  raw_score: number;
  capped_score: number;
}

export interface SubmissionSummary {
  submission_id: string;
  status: SubmissionStatus;
  categories: CategoryScore[];
  raw_total: number;
  capped_total: number;
  overall_cap: number;
  teaching_credits: number;
  min_teaching_credits: number;
  min_required: number;
  meets_min_teaching_credits: boolean;
  meets_min_required: boolean;
  pending_assessments: number;
}

export interface SubmissionTotals {
  submission_id: string;
  status: SubmissionStatus;
  submitted_at: string | null;
  categories: CategoryScore[];
  raw_total: number;
  capped_total: number;
}

export interface Approval {
  id: string;
  submission_id: string;
  signer_id: string;
  role: SignerRole;
  decision: ApprovalDecision;
  comment: string | null;
  signed_at: string;
}

export interface Assessment {
  id: string;
  entry_id: string;
  assessor_id: string;
  position_used: PositionCode;
  value_given: number;
  comment: string | null;
  assessed_at: string;
}

export interface AssessmentQueueItem {
  entry: Entry;
  lecturer_id: string;
  lecturer_name_th: string;
  department_id: number;
  item_label_th: string;
  assessor_position: PositionCode;
  range_basis: RangeBasis | null;
  weight_min: number | null;
  weight_max: number | null;
  my_assessment: Assessment | null;
}

export interface Evidence {
  id: string;
  entry_id: string;
  ref_code: string | null;
  label: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  checksum: string | null;
  status: EvidenceStatus;
  uploaded_by: string;
  created_at: string;
}

export interface EvidenceUpload {
  evidence: Evidence;
  upload_url: string;
  fields: Record<string, string>;
  expires_at: string;
}

/** A publication's own evidence (not tied to a workload entry), same shape as Evidence */
export interface PublicationEvidence {
  id: string;
  publication_id: number;
  label: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  checksum: string | null;
  status: EvidenceStatus;
  uploaded_by: string;
  created_at: string;
}

export interface PublicationEvidenceUpload {
  evidence: PublicationEvidence;
  upload_url: string;
  fields: Record<string, string>;
  expires_at: string;
}

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface Verification {
  verification_status: VerificationStatus;
  verification_note: string | null;
  verified_by: string | null;
  verified_at: string | null;
}

export interface PublicationVerification extends Verification {
  /** A sheet line claims the publication, so a reviewer checks it */
  claimed: boolean;
}

/** docs/v2/permissions.md */
export type Role = 'lecturer' | 'staff' | 'reviewer' | 'executive' | 'admin';

export interface Me {
  lecturer: Lecturer;
  roles: Role[];
  positions: Position[];
  signer_roles: SignerRole[];
  open_rounds: EvaluationRound[];
}

// --- lecturer work (GET /lecturers/{id}/work) ---------------------------------------

export interface WorkEntry {
  entry_id: string;
  submission_id: string;
  submission_status: SubmissionStatus;
  round_id: number;
  round_name_th: string;
  academic_year: number;
  semester: number | null;
  section_code: string;
  section_name_th: string;
  item_label_th: string;
  title: string | null;
  course_code: string | null;
  quantity: number;
  score: number;
  /** Supporting files attached to this entry */
  evidence_count: number;
  /** The publication this entry claims, if any */
  publication_id: number | null;
}

export interface WorkCategoryGroup {
  code: string;
  name_th: string;
  entries: WorkEntry[];
  /** Sum of entries' score in this category, this year */
  total_score: number;
}

export interface WorkPublication {
  publication_id: number;
  title: string;
  publication_year: number | null;
  /** publication_year in B.E. */
  academic_year: number | null;
  venue: string | null;
  doi: string | null;
  author_order: number | null;
  verification_status: VerificationStatus;
}

export interface WorkYearGroup {
  academic_year: number;
  categories: WorkCategoryGroup[];
  publications: WorkPublication[];
  /** Sum of every entry's score in this year */
  total_score: number;
}

/** Where points were cut: a rubric section over its own cap, or the category over its cap */
export interface WorkRoundCut {
  level: 'section' | 'category';
  code: string;
  name_th: string;
  cap: number;
  /** What it added up to before this cap */
  before_cap: number;
  /** What it counts for after this cap */
  counted: number;
}

export interface WorkRoundCategory {
  code: string;
  name_th: string;
  cap: number;
  /** Sum of the entries before any cap */
  raw_score: number;
  capped_score: number;
  /** Each cap that cut points in this category, section caps first */
  cuts: WorkRoundCut[];
}

/** The lecturer's sheet in a round, scored like /submissions/{id}/summary */
export interface WorkRoundSubmission {
  submission_id: string;
  status: SubmissionStatus;
  /** Every category of the round's rubric */
  categories: WorkRoundCategory[];
  raw_total: number;
  /** After the category caps and the overall cap */
  capped_total: number;
  teaching_credits: number;
}

/** One evaluation round and the lecturer's sheet in it; not narrowed by the category filter */
export interface WorkRound {
  round_id: number;
  name_th: string;
  academic_year: number;
  semester: number | null;
  period_start: string;
  period_end: string;
  submit_due_at: string | null;
  is_open: boolean;
  min_required: number;
  min_teaching_credits: number;
  overall_cap: number;
  /** null: no sheet in this round */
  submission: WorkRoundSubmission | null;
}

export interface LecturerWork {
  lecturer_id: string;
  lecturer_name_th: string;
  filters: {
    academic_year_from: number | null;
    academic_year_to: number | null;
    category: string | null;
    category_name_th: string | null;
  };
  /** Newest academic year first */
  years: WorkYearGroup[];
  total: number;
  /** Every B.E. year with any work, newest first */
  available_years: number[];
  /** Newest first: rounds with a sheet, open rounds, and closed rounds since the first sheet */
  rounds: WorkRound[];
}

// --- review queues (GET /verifications/*) and audit log -------------------------------

/** One lecturer the caller reviews in one round, and where their sheet stands */
export interface MyReviewAssignment {
  round_id: number;
  reviewee_id: string;
  reviewee_name_th: string;
  submission_id: string | null;
  submission_status: SubmissionStatus | null;
}

/** Who reviews whom in one round (V4 #293); only listed while the round is open and before its submit_due_at */
export interface ReviewerAssignment {
  id: string;
  round_id: number;
  round_name_th: string;
  reviewer_id: string;
  reviewer_name_th: string;
  reviewee_id: string;
  reviewee_name_th: string;
  assigned_by: string;
  created_at: string;
}

/** A role an admin granted in the app (staff, executive, admin); reviewer is derived, not stored */
export interface UserRole {
  lecturer_id: string;
  lecturer_name_th: string;
  role: Role;
  granted_by: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_roles: string;
  request: string | null;
  action: 'insert' | 'update' | 'delete';
  entity: string;
  entity_id: string;
  changes: Record<string, unknown> | null;
}
