import {
  getApplicationDashboardCounts,
  getApplicationDetails,
  getApplicationResumeKey,
  getApplicationReviewDetails,
  listApplicationReviewQueue,
  decideOnApplication,
  listApplications,
  updateApplicationProgress,
  withdrawApplication,
} from "../repositories/application.repository.js";
import { getCandidateResumeFile } from "./candidate-resume-storage.js";
import { calculateResumeMatch } from "./resume-match.service.js";

const stages = new Set(["SCREENING", "PHONE_SCREEN", "TECHNICAL_INTERVIEW", "HR_INTERVIEW", "OFFER"]);

function serviceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function parseId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw serviceError("Application ID must be a positive integer", 400);
  return id;
}

async function withResumeMatch(application) {
  if (!application) return application;
  const { resume_key: resumeKey, resume_url: resumeUrl, ...data } = application;
  return { ...data, resume_match: await calculateResumeMatch(resumeKey ?? resumeUrl, application.jd_content) };
}

async function mapWithConcurrency(items, concurrency, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function parseApplicationListQuery(query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const pageSize = query.page_size === undefined ? 20 : Number(query.page_size);
  const status = query.status ? String(query.status).trim().toUpperCase() : undefined;
  const stage = query.stage ? String(query.stage).trim().toUpperCase() : undefined;
  const search = query.search ? String(query.search).trim().slice(0, 150) : undefined;
  if (!Number.isSafeInteger(page) || page < 1) throw serviceError("page must be a positive integer", 400);
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw serviceError("page_size must be between 1 and 100", 400);
  if (status && !["APPLIED", "SCREENING", "SHORTLISTED", "REJECTED", "WITHDRAWN", "HIRED"].includes(status)) throw serviceError("Unsupported application status filter", 400);
  if (stage && !stages.has(stage)) throw serviceError("Unsupported screening stage filter", 400);
  return { page, pageSize, status, stage, search, offset: (page - 1) * pageSize };
}

export async function getApplicationDashboardService(organizationId) {
  return getApplicationDashboardCounts(organizationId);
}

export async function listApplicationsService(organizationId, query) {
  const parsed = parseApplicationListQuery(query);
  const result = await listApplications({ organizationId, ...parsed, limit: parsed.pageSize });
  const items = await mapWithConcurrency(result.items, 4, withResumeMatch);
  return {
    ...result,
    items,
    page: parsed.page,
    page_size: parsed.pageSize,
    total_pages: Math.ceil(result.total / parsed.pageSize),
  };
}

export async function getApplicationDetailsService(idValue, organizationId) {
  const application = await getApplicationDetails(parseId(idValue), organizationId);
  if (!application) throw serviceError("Application not found", 404);
  return withResumeMatch(application);
}

export async function getApplicationResumeFileService(idValue, organizationId) {
  const id = parseId(idValue);
  const application = await getApplicationResumeKey(id, organizationId);
  if (!application) throw serviceError("Application not found", 404);
  if (!application.resume_url) throw serviceError("No resume was submitted with this application", 404);
  return getCandidateResumeFile(application.resume_url);
}

function requireHiringManager(user) {
  if (Number(user.role_id) !== 3) throw serviceError("Hiring Manager role is required", 403);
}

export async function getApplicationReviewQueueService(user) {
  requireHiringManager(user);
  return listApplicationReviewQueue(user.organization_id);
}

export async function getApplicationReviewDetailsService(idValue, user) {
  requireHiringManager(user);
  const application = await getApplicationReviewDetails(parseId(idValue), user.organization_id);
  if (!application) throw serviceError("Application not found", 404);
  if (!application.completed_interviews.length) throw serviceError("A completed interview is required before review", 409);
  return withResumeMatch(application);
}

export async function decideOnApplicationService(idValue, data, user) {
  requireHiringManager(user);
  const decision = typeof data.decision === "string" ? data.decision.trim().toUpperCase() : "";
  if (!["SELECTED", "REJECTED"].includes(decision)) throw serviceError("decision must be SELECTED or REJECTED", 400);
  const comments = typeof data.comments === "string" ? data.comments.trim() : "";
  if (!comments) throw serviceError("A nonempty decision comment is required", 400);
  if (comments.length > 5000) throw serviceError("Comments cannot exceed 5000 characters", 400);
  const application = await decideOnApplication({ applicationId: parseId(idValue), organizationId: user.organization_id, userId: user.id, decision, comments });
  if (!application) throw serviceError("Application not found", 404);
  return withResumeMatch(application);
}

async function changeProgress(idValue, data, user, targetStatus, targetStage) {
  const isFinalDecision = ["SHORTLISTED", "REJECTED"].includes(targetStatus);
  const decisionComments = isFinalDecision ? data.comments?.trim() ?? null : null;
  if (isFinalDecision && !decisionComments) {
    throw serviceError("Comments are required when shortlisting or rejecting an application", 400);
  }
  if (decisionComments && decisionComments.length > 5000) throw serviceError("Comments cannot exceed 5000 characters", 400);
  const application = await updateApplicationProgress({
    applicationId: parseId(idValue),
    organizationId: user.organization_id,
    userId: user.id,
    status: targetStatus,
    stage: targetStage,
    decisionComments,
    reason: typeof data.comments === "string" ? data.comments.trim() || null : null,
  });
  if (!application) throw serviceError("Application not found", 404);
  return withResumeMatch(application);
}

export function moveApplicationToStageService(id, data, user) {
  const stage = typeof data.stage === "string" ? data.stage.trim().toUpperCase() : "";
  if (!stages.has(stage)) throw serviceError("A valid screening stage is required", 400);
  return changeProgress(id, { ...data, comments: data.comments ?? null }, user, "SCREENING", stage);
}

export function shortlistApplicationService(id, data, user) {
  return changeProgress(id, data, user, "SHORTLISTED", "SHORTLISTED");
}

export function rejectApplicationService(id, data, user) {
  return changeProgress(id, data, user, "REJECTED", "REJECTED");
}

function withdrawalReason(data) {
  const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
  if (!reason) throw serviceError("A withdrawal reason is required", 400);
  if (reason.length > 5000) throw serviceError("Withdrawal reason cannot exceed 5000 characters", 400);
  return reason;
}

async function withdraw({ id, organizationId, actorId, actorType, candidateId, data }) {
  const result = await withdrawApplication({
    applicationId: parseId(id), organizationId, actorId, actorType, candidateId,
    reason: withdrawalReason(data),
  });
  const errors = {
    not_found: ["Application not found", 404],
    hired: ["A hired application cannot be withdrawn", 409],
    accepted_offer: ["After offer acceptance, contact the recruiter to record your withdrawal", 409],
    not_withdrawable: ["This application can no longer be withdrawn", 409],
    onboarding_transition: ["The onboarding record cannot be cancelled from its current status", 409],
  };
  if (result.error) {
    const [message, statusCode] = errors[result.error] ?? ["Unable to withdraw this application", 409];
    throw serviceError(message, statusCode);
  }
  return withResumeMatch(result);
}

export function withdrawCandidateApplicationService(id, data, candidate) {
  return withdraw({ id, organizationId: candidate.organization_id, candidateId: candidate.id, actorId: candidate.id, actorType: "CANDIDATE", data });
}

export function withdrawManagedApplicationService(id, data, user) {
  return withdraw({ id, organizationId: user.organization_id, actorId: user.id, actorType: "MANAGEMENT_USER", data });
}
