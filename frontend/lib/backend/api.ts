import 'server-only';

import { backend, backendOrNull } from '@/lib/backend/client';
import type {
  AccountKind,
  Approval,
  Assessment,
  AssessmentQueueItem,
  Department,
  DepartmentReport,
  Education,
  EvaluationRound,
  Evidence,
  Expertise,
  Lecturer,
  LecturerPublication,
  LecturerWork,
  ListResponse,
  Me,
  PageResponse,
  Position,
  Publication,
  PublicationEvidence,
  PublicationProfile,
  ResearchInterest,
  RoundReport,
  RubricCategory,
  RubricForm,
  RubricVersion,
  Submission,
  SubmissionDetail,
  SubmissionStatus,
  SubmissionSummary,
  SubmissionTotals,
  TeachingOffering,
  PublicationVerification,
  AuditLogEntry,
  MyReviewAssignment,
  ReviewerAssignment,
  UserRole,
} from '@/types/backend';

/** Reads (GET) used by the /manage pages. Changes live in app/manage/actions/. */

export const PAGE_SIZE = 20;
/** The backend's largest page; enough for dropdowns of master data */
export const MAX_PAGE = 100;

// --- people -------------------------------------------------------------------------

export const getMe = () => backend<Me>('GET', '/me');

export const listLecturers = (query: {
  q?: string;
  department_id?: number;
  is_active?: boolean;
  /** Lecturers unless asked: staff accounts (#399) are listed only with 'staff' */
  kind?: AccountKind;
  limit?: number;
  offset?: number;
}) => backend<PageResponse<Lecturer>>('GET', '/lecturers', { query });

export const getLecturer = (id: string) => backendOrNull<Lecturer>(`/lecturers/${id}`);

/** Everything one lecturer did, filtered by a B.E. academic year range and rubric category code */
export const getLecturerWork = (
  lecturerId: string,
  query: { academic_year_from?: number; academic_year_to?: number; category?: string }
) => backend<LecturerWork>('GET', `/lecturers/${lecturerId}/work`, { query });

export const listPositions = (lecturerId: string) =>
  backend<ListResponse<Position>>('GET', `/lecturers/${lecturerId}/positions`);

export const listDepartments = (isActive?: boolean) =>
  backend<PageResponse<Department>>('GET', '/departments', {
    query: { limit: MAX_PAGE, is_active: isActive },
  });

/** Every lecturer's category totals in the department across a B.E. academic year range */
export const getDepartmentReport = (
  departmentId: number,
  query: {
    academic_year_from: number;
    academic_year_to: number;
    category_code?: string;
    lecturer_id?: string;
  }
) => backend<DepartmentReport>('GET', `/departments/${departmentId}/report`, { query });

// --- lecturer academic profile ------------------------------------------------------

export const listEducations = (lecturerId: string) =>
  backend<ListResponse<Education>>('GET', `/lecturers/${lecturerId}/educations`);

export const listLecturerResearchInterests = (lecturerId: string) =>
  backend<ListResponse<ResearchInterest>>('GET', `/lecturers/${lecturerId}/research-interests`);

export const listLecturerExpertise = (lecturerId: string) =>
  backend<ListResponse<Expertise>>('GET', `/lecturers/${lecturerId}/expertise`);

export const listPublicationProfiles = (lecturerId: string) =>
  backend<ListResponse<PublicationProfile>>(
    'GET',
    `/lecturers/${lecturerId}/publication-profiles`
  );

export const listLecturerPublications = (lecturerId: string) =>
  backend<PageResponse<LecturerPublication>>('GET', `/lecturers/${lecturerId}/publications`, {
    query: { limit: MAX_PAGE },
  });

/** One lecturer's own works, searchable and paged (the central list holds everyone's) */
export const listMyPublications = (
  lecturerId: string,
  query: { q?: string; publication_year?: number; limit?: number; offset?: number }
) =>
  backend<PageResponse<LecturerPublication>>('GET', `/lecturers/${lecturerId}/publications`, {
    query,
  });

export const listResearchInterests = (query: { q?: string; limit?: number; offset?: number }) =>
  backend<PageResponse<ResearchInterest>>('GET', '/research-interests', { query });

export const listExpertise = (query: { q?: string; limit?: number; offset?: number }) =>
  backend<PageResponse<Expertise>>('GET', '/expertise', { query });

export const listPublications = (query: {
  q?: string;
  publication_year?: number;
  limit?: number;
  offset?: number;
}) => backend<PageResponse<Publication>>('GET', '/publications', { query });

export const getPublication = (id: number) => backendOrNull<Publication>(`/publications/${id}`);

export const listTeachingOfferings = (
  lecturerId: string,
  query: { academic_year?: number; term?: number } = {}
) =>
  backend<PageResponse<TeachingOffering>>('GET', `/lecturers/${lecturerId}/teaching-offerings`, {
    query: { ...query, limit: MAX_PAGE },
  });

export const getTeachingOffering = (id: string) =>
  backendOrNull<TeachingOffering>(`/teaching-offerings/${id}`);

export const getPublicationVerification = (id: number) =>
  backend<PublicationVerification>('GET', `/publications/${id}/verification`);

export const listPublicationEvidence = (publicationId: number) =>
  backend<ListResponse<PublicationEvidence>>('GET', `/publications/${publicationId}/evidence`);

// --- rubric -------------------------------------------------------------------------

export const listRubricVersions = () =>
  backend<PageResponse<RubricVersion>>('GET', '/rubric-versions', {
    query: { limit: MAX_PAGE },
  });

export const getRubricForm = (versionId: number) =>
  backendOrNull<RubricForm>(`/rubric-versions/${versionId}/form`);

export const listRubricCategories = (versionId: number) =>
  backend<ListResponse<RubricCategory>>('GET', `/rubric-versions/${versionId}/categories`);

// --- rounds -------------------------------------------------------------------------

export const listRounds = (isOpen?: boolean) =>
  backend<PageResponse<EvaluationRound>>('GET', '/rounds', {
    query: { limit: MAX_PAGE, is_open: isOpen },
  });

/** open: takes work; overdue: still marked open but past its submit_due_at; closed: not open */
export type RoundState = 'open' | 'overdue' | 'closed';

/** Every round, newest period first, with what state it is in right now. Only `open` rounds
 * take new reviewer assignments (the backend refuses the others). */
export async function listRoundsWithState(): Promise<
  { round: EvaluationRound; state: RoundState; daysLeft: number | null }[]
> {
  const { items } = await listRounds();
  const now = Date.now();
  return items.map((round) => {
    const due = round.submit_due_at ? new Date(round.submit_due_at).getTime() : null;
    return {
      round,
      state: !round.is_open ? 'closed' : due !== null && due <= now ? 'overdue' : 'open',
      // Whole days until the deadline (0 = due today); null when the round has no deadline
      daysLeft: due === null ? null : Math.ceil((due - now) / 86_400_000),
    };
  });
}

export const getRound = (id: number) => backendOrNull<EvaluationRound>(`/rounds/${id}`);

export const listRoundSubmissions = (
  roundId: number,
  query: { department_id?: number; status?: SubmissionStatus; offset?: number }
) =>
  backend<PageResponse<Submission>>('GET', `/rounds/${roundId}/submissions`, {
    query: { ...query, limit: PAGE_SIZE },
  });

export const getRoundReport = (roundId: number, departmentId?: number) =>
  backend<RoundReport>('GET', `/rounds/${roundId}/report`, {
    query: { department_id: departmentId },
  });

// --- submissions --------------------------------------------------------------------

export const listSubmissions = (query: {
  round_id?: number;
  lecturer_id?: string;
  status?: SubmissionStatus;
  offset?: number;
  limit?: number;
}) =>
  backend<PageResponse<Submission>>('GET', '/submissions', {
    query: { ...query, limit: query.limit ?? PAGE_SIZE },
  });

export const getSubmission = (id: string) =>
  backendOrNull<SubmissionDetail>(`/submissions/${id}`);

export const getSubmissionSummary = (id: string) =>
  backend<SubmissionSummary>('GET', `/submissions/${id}/summary`);

/** Frozen totals exist only after the submission was sent (409 before) */
export async function getSubmissionTotals(id: string): Promise<SubmissionTotals | null> {
  try {
    return await backend<SubmissionTotals>('GET', `/submissions/${id}/totals`);
  } catch {
    return null;
  }
}

export const listApprovals = (id: string) =>
  backend<ListResponse<Approval>>('GET', `/submissions/${id}/approvals`);

export const listEvidence = (entryId: string) =>
  backend<ListResponse<Evidence>>('GET', `/entries/${entryId}/evidence`);

export const listEntryAssessments = (entryId: string) =>
  backend<ListResponse<Assessment>>('GET', `/entries/${entryId}/assessments`);

export const listAssessmentQueue = (query: {
  round_id?: number;
  status?: 'pending' | 'done';
  offset?: number;
}) =>
  backend<PageResponse<AssessmentQueueItem>>('GET', '/assessments', {
    query: { ...query, limit: PAGE_SIZE },
  });

// --- review and audit ---------------------------------------------------------------

/** The caller's active reviewer assignments (reviewers only; anyone else gets 403) */
export const listMyReviewAssignments = () =>
  backend<ListResponse<MyReviewAssignment>>('GET', '/verifications/assignments');

export const listAuditLog = (query: {
  entity?: string;
  entity_id?: string;
  actor_id?: string;
  offset?: number;
}) => backend<PageResponse<AuditLogEntry>>('GET', '/audit-log', { query: { ...query, limit: PAGE_SIZE } });

/** Who reviews whom (V4 #293): executive/admin see everyone's; a reviewer sees their own. Only rounds still accepting work. */
export const listReviewerAssignments = (
  query: { round_id?: number; reviewer_id?: string; reviewee_id?: string } = {}
) =>
  backend<ListResponse<ReviewerAssignment>>('GET', '/reviewer-assignments', { query });

/** Roles an admin granted in the app (admin only). Cognito groups are not listed. */
export const listUserRoles = () => backend<ListResponse<UserRole>>('GET', '/user-roles');

/** Run reads in parallel, but keep one failing section from breaking the whole page */
export async function settle<T>(promise: Promise<T>): Promise<{ data: T | null; error: string | null }> {
  try {
    return { data: await promise, error: null };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error.message : String(error) };
  }
}
