import { addFeedback, changeInterview, completeInterview, createInterview, getActiveInterviewers, getInterview, listInterviews, listCandidateInterviews, listInterviewHistory, getInterviewSchedulingOptions } from "../repositories/interview.repository.js";
const fail=(m,s=400)=>Object.assign(new Error(m),{statusCode:s});
const id=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<1)throw fail("ID must be a positive integer");return n;};
const mysqlDateTime=value=>{
  if(typeof value!=="string")return value;
  if(!value.includes("T"))return value;
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))throw fail("scheduled_at must be a valid date and time");
  return date.toISOString().slice(0,19).replace("T"," ");
};
const recruiter=u=>u.role_name?.toLowerCase()==="recruiter";
const interviewer=u=>u.role_name?.toLowerCase()==="interviewer";
export async function listService(user){ return listInterviews(user.organization_id,user.id,interviewer(user)); }
export async function candidateListService(candidate){ return listCandidateInterviews(candidate.id, candidate.organization_id); }
export async function schedulingOptionsService(user){if(!recruiter(user))throw fail("Only recruiters can schedule interviews",403);return getInterviewSchedulingOptions(user.organization_id);}
export async function historyService(value,user){
  const role = user.role_name?.toLowerCase();
  if (role !== "recruiter" && role !== "hiring manager") throw fail("Recruiter or Hiring Manager access is required",403);
  const interview = await getInterview(id(value),user.organization_id,user.id,false);
  if (!interview) throw fail("Interview not found",404);
  return listInterviewHistory(interview.id,user.organization_id);
}
export async function detailService(value,user){const row=await getInterview(id(value),user.organization_id,user.id,interviewer(user));if(!row)throw fail("Interview not found",404);return row;}
export async function createService(input,user){if(!recruiter(user))throw fail("Only recruiters can schedule interviews",403); if(!Array.isArray(input.panel_member_ids)||!input.panel_member_ids.length)throw fail("At least one panel member is required");const ids=[...new Set(input.panel_member_ids.map(id))];if(ids.length!==input.panel_member_ids.length)throw fail("Panel members must be unique");const active=await getActiveInterviewers(user.organization_id,ids);if(active.length!==ids.length)throw fail("Every panel member must be an active interviewer in this organization");
 if(!input.interview_type||!input.title||!input.scheduled_at||!Number.isInteger(Number(input.duration_minutes))||Number(input.duration_minutes)<1)throw fail("Interview type, title, date/time and positive duration are required");
 const newId=await createInterview({...input,scheduled_at:mysqlDateTime(input.scheduled_at),application_id:id(input.application_id),organization_id:user.organization_id,created_by:user.id,panel_member_ids:ids});return detailService(newId,user);}
export async function updateService(value,input,user){if(!recruiter(user))throw fail("Only recruiters can manage interviews",403);const interview=await detailService(value,user);const patch={};for(const key of ["interview_type","title","scheduled_at","duration_minutes","meeting_url","location"])if(input[key]!==undefined)patch[key]=input[key];if(patch.scheduled_at!==undefined)patch.scheduled_at=mysqlDateTime(patch.scheduled_at);if(input.status!==undefined){if(input.status!=="CANCELLED")throw fail("Only cancellation is supported for status updates");patch.status="CANCELLED";}if(patch.duration_minutes!==undefined&&(!Number.isInteger(Number(patch.duration_minutes))||Number(patch.duration_minutes)<1))throw fail("duration_minutes must be positive");if(interview.status==="CANCELLED")throw fail("Cancelled interviews cannot be changed",409);await changeInterview(interview.id,user.organization_id,patch,user.id);return detailService(value,user);}
export async function completeService(value,user){const isRecruiter=recruiter(user);const isInterviewer=interviewer(user);if(!isRecruiter&&!isInterviewer)throw fail("Only recruiters or interviewers can complete interviews",403);await completeInterview(id(value),user.organization_id,user.id,isInterviewer);return detailService(value,user);}
export async function feedbackService(value,input,user){if(!interviewer(user))throw fail("Only interviewers can submit feedback",403);const interview=await detailService(value,user);if(!interview.panel_members.some(p=>Number(p.id)===Number(user.id)))throw fail("You are not assigned to this interview",403);if(interview.status!=="COMPLETED")throw fail("Feedback can only be submitted after interview completion",409);if(!Number.isInteger(Number(input.rating))||Number(input.rating)<1||Number(input.rating)>5)throw fail("rating must be between 1 and 5");if(!input.recommendation)throw fail("recommendation is required");try{await addFeedback({interview_id:interview.id,interviewer_id:user.id,organization_id:user.organization_id,rating:Number(input.rating),recommendation:input.recommendation,strengths:input.strengths??null,weaknesses:input.weaknesses??null,comments:input.comments??null});}catch(e){if(e.code==="ER_DUP_ENTRY")throw fail("Feedback has already been submitted for this interview",409);throw e;}return detailService(value,user);}
