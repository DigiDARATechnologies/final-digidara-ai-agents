import { gatewayInvokeUrl, invokeAgent } from "./gatewayClient";
import { reportPointsActivity } from "./points";
import { sessionToken } from "./session";

const INVOKE_URL = gatewayInvokeUrl(import.meta.env.VITE_JOB_AGENT_NAME, "job_agent");
function invoke<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return invokeAgent<T>(INVOKE_URL, action, payload);
}

// Unlike Aptitude/CodeForge/Communication, this agent needs no session token
// in the payload — the orchestrator gateway itself verifies the platform
// login and forwards a signed identity header directly to the agent (see
// agents/job_agent/auth.py), so every call below just needs the platform
// bearer token gatewayClient.ts already attaches from localStorage.

export interface JobFetchProfile {
  user_id: string;
  full_name: string | null;
  skills: string[];
  preferred_titles: string[];
  preferred_locations: string[];
  preferred_work_mode: string;
  experience_years: number;
  experience_provided?: boolean;
  resume_url: string;
  resume_original_name: string | null;
  profile_completed: boolean;
  onboarding_step?: string;
  onboarding_prompt?: string;
  onboarding_options?: Array<{ label: string; value: string }>;
  plan_tier: string;
}

export interface JobFeedItem {
  id: number;
  title: string;
  company: string;
  location: string | null;
  work_mode: string | null;
  employment_type: string | null;
  apply_url: string;
  description: string | null;
  skills: string[];
  match_score: number;
  match_reasons: string[];
  is_saved: number;
  application_status: string | null;
  trust_score?: number;
  source_type?: string;
  source_label?: string;
  trust_badge?: string;
  is_verified?: boolean;
  seniority_tier?: "entry" | "growth" | "senior";
  salary_text?: string | null;
  experience_min?: number | null;
  experience_max?: number | null;
  matching_skills?: string[];
  missing_skills?: string[];
  preparation_tips?: string;
  application_label?: string;
  verification_note?: string;
}

export interface SavedJobItem {
  id: number;
  title: string;
  company: string;
  location: string | null;
  work_mode: string | null;
  apply_url: string;
  status: string;
  expires_at: string | null;
  application_status: string | null;
  updated_at: string;
}

export interface AppliedJobItem {
  id: number;
  title: string;
  company: string;
  location: string | null;
  apply_url: string;
  application_status: string;
  applied_at: string | null;
  updated_at: string;
}

export interface HiddenJobItem {
  id: number;
  title: string;
  company: string;
  location: string | null;
  work_mode: string | null;
  apply_url: string;
  status: string;
  updated_at: string;
}

export function checkJobFetchHealth() {
  return invoke<{ status: string }>("health").then((result) => result.status === "ok");
}

export function ensureJobFetchProfile() {
  return invoke<{ user_id: string; profile_completed: boolean; plan_tier: string }>("ensure_profile");
}

export function getJobFetchProfile() {
  return invoke<{ profile: JobFetchProfile }>("get_profile").then((result) => result.profile);
}

export function updateJobFetchProfile(profile: {
  full_name?: string;
  skills: string[];
  preferred_titles: string[];
  preferred_locations: string[];
  preferred_work_mode?: string;
  experience_years?: number;
  resume_url?: string;
}) {
  return invoke<{ message: string; profile_completed: boolean }>("update_profile", profile);
}

export interface JobAgentChatResponse {
  reply: string;
  show_jobs?: boolean;
  updated_profile: {
    full_name?: string;
    skills: string[];
    preferred_locations: string[];
    preferred_titles: string[];
    preferred_work_mode: string;
    experience_years: number;
    experience_provided?: boolean;
    profile_completed?: boolean;
    changed_fields: string[];
  };
  suggested_actions: Array<{ label: string; value: string }>;
  matched_jobs: JobFeedItem[];
  conversation_id?: string;
  memory_status?: "saved" | "degraded";
  profile_status?: {
    completed: boolean;
    missing_fields: string[];
    resume_decision_pending: boolean;
  };
  search_context?: {
    titles: string[];
    locations: string[];
    work_mode: string | null;
    role_label: string;
  };
}

export interface JobConversation {
  id: string;
  title: string;
  status: string;
  last_message_at?: string | null;
  created_at: string;
  updated_at: string;
  messages?: Array<{ id: number; role: "user" | "assistant"; content: string; created_at: string }>;
}

export interface JobMemory {
  id: number;
  memory_key: string;
  memory_type: string;
  value: unknown;
  confidence: number;
  source_conversation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export function ensureJobConversation(conversationId: string, title = "Job Agent") {
  return invoke<{ conversation_id: string }>("create_conversation", { conversation_id: conversationId, title });
}

export function listJobConversations(limit = 50) {
  return invoke<{ conversations: JobConversation[] }>("list_conversations", { limit });
}

export function getJobConversation(conversationId: string) {
  return invoke<{ conversation: JobConversation }>("get_conversation", { conversation_id: conversationId });
}

export function deleteJobConversation(conversationId: string) {
  return invoke<{ message: string }>("delete_conversation", { conversation_id: conversationId });
}

export function clearJobConversations() {
  return invoke<{ message: string; deleted: number }>("clear_conversations");
}

export function listJobMemories() {
  return invoke<{ memories: JobMemory[] }>("list_memories");
}

export function forgetJobMemory(memoryId: number) {
  return invoke<{ message: string }>("forget_memory", { memory_id: memoryId });
}

export function chatWithJobAgent(
  message: string,
  history: Array<{ role: string; content: string }> = [],
  selectedJobId?: number,
  conversationId?: string,
  clientMessageId?: string,
) {
  const randomPart = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return invoke<JobAgentChatResponse>("chat", {
    message,
    history,
    selected_job_id: selectedJobId,
    conversation_id: conversationId,
    client_message_id: clientMessageId || `m_${randomPart}`,
  });
}

/** Resume upload — the one job_agent action that isn't plain JSON, so it
 * bypasses gatewayClient.ts's invoke() and posts multipart directly, the
 * same shape resumeBuilderApi.ts's upload uses. The platform bearer token
 * still has to be attached by hand here since this doesn't go through
 * invokeAgent(). */
export async function uploadJobFetchResume(file: File): Promise<{ message: string; filename: string }> {
  const form = new FormData();
  form.append("action", "upload_resume");
  form.append("payload", "{}");
  form.append("file", file);
  const token = sessionToken();
  const response = await fetch(INVOKE_URL, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const body = await response.json().catch(() => ({}));
  reportPointsActivity(response.status);
  if (!response.ok) throw new Error(body.error || body.message || response.statusText);
  return body;
}

/** Download the authenticated user's stored resume file blob. */
export async function downloadJobFetchResume(): Promise<Blob> {
  const token = sessionToken();
  const response = await fetch(INVOKE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action: "download_resume", payload: {} }),
  });
  reportPointsActivity(response.status);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || body.message || "Failed to download resume");
  }
  return response.blob();
}


export function getJobFeed(filters: { q?: string; location?: string; work_mode?: string; category?: string; saved?: boolean; limit?: number; offset?: number } = {}) {
  return invoke<{ jobs: JobFeedItem[]; total: number; returned: number; plan_tier: string; limit: number; offset: number; has_more: boolean }>(
    "get_feed",
    filters,
  );
}

export function jobFetchAction(jobId: number, action: "save" | "unsave" | "hide" | "unhide" | "apply") {
  return invoke<{ message: string; action: string }>("job_action", { job_id: jobId, action });
}

/** Records that the student opened a job's apply link (not an application). */
export function jobFetchApplyClick(target: { jobId?: number; applyUrl?: string }) {
  return invoke<{ message: string; job_id: number }>("apply_click", { job_id: target.jobId, apply_url: target.applyUrl });
}

export function updateJobApplicationStatus(
  jobId: number,
  status: "applied" | "screening" | "interview" | "offer" | "rejected" | "withdrawn" | string,
) {
  return invoke<{ message: string; job_id: number; application_status: string }>("update_application_status", {
    job_id: jobId,
    status,
  });
}

export function getJobFetchApplications() {
  return invoke<{ applications: AppliedJobItem[] }>("get_applications");
}

export function getSavedJobFetchJobs() {
  return invoke<{ jobs: SavedJobItem[] }>("get_saved_jobs");
}

export function getHiddenJobFetchJobs() {
  return invoke<{ jobs: HiddenJobItem[] }>("get_hidden_jobs");
}

// --- Admin (gated server-side on the gateway's verified
// X-Digidara-Is-Admin header — see agents/job_agent/auth.py) ---

export interface ApplicationStats {
  summary: {
    applications: number; students_applied: number; jobs_applied_to: number;
    apply_clicks: number; students_clicked: number; clicked_not_marked: number;
    students: number; profiles_completed: number; percent_of_students_applied: number; days: number;
  };
  by_status: Array<{ status: string; applications: number }>;
  daily: Array<{ day: string; applications: number; students: number }>;
  top_jobs: Array<{ id: number; title: string; company: string; location: string | null; applications: number }>;
  by_company: Array<{ company: string; applications: number; students: number }>;
  by_category: Array<{ category: string; applications: number }>;
  by_location: Array<{ location: string; applications: number }>;
  by_source: Array<{ source: string; applications: number }>;
  students: Array<{ user_id: string; full_name: string | null; applications: number; interviews_or_offers: number;
    apply_clicks: number; last_activity_at: string | null }>;
}

export interface StudentApplication {
  id: number; title: string; company: string; location: string | null; category: string | null; apply_url: string;
  application_status: string | null; applied_at: string | null; apply_clicks: number; last_apply_click_at: string | null;
}

export function adminApplicationStats(days: number) {
  return invoke<ApplicationStats>("admin_application_stats", { days });
}

export function adminUserApplications(userId: string) {
  return invoke<{ user_id: string; applications: StudentApplication[] }>("admin_user_applications", { user_id: userId });
}

export function adminListUsers() {
  return invoke<{ users: Array<Record<string, any>> }>("admin_list_users");
}

export function adminUpdatePlan(userId: string, planTier: "free" | "pro") {
  return invoke<{ message: string; plan_tier: string }>("admin_update_plan", { user_id: userId, plan_tier: planTier });
}

export interface PageInfo {
  total: number;
  limit: number;
  offset: number;
}

export function adminListJobs(
  filters: { status?: string; category?: string; location?: string; limit?: number; offset?: number } = {},
) {
  const payload: Record<string, string | number> = {};
  if (filters.status) payload.status = filters.status;
  if (filters.category) payload.category = filters.category;
  if (filters.location) payload.location = filters.location;
  if (filters.limit != null) payload.limit = filters.limit;
  if (filters.offset != null) payload.offset = filters.offset;
  return invoke<{ jobs: Array<Record<string, any>> } & PageInfo>("admin_list_jobs", payload);
}

export function adminListCategories() {
  return invoke<{ categories: Array<{ id: string; label: string }> }>("admin_list_categories");
}

export function adminUpdateJobStatus(jobId: number, status: "pending" | "active" | "rejected" | "expired") {
  return invoke<{ message: string; status: string }>("admin_update_job_status", { job_id: jobId, status });
}

export function adminBulkUpdateJobStatus(jobIds: number[] | "all_pending", status: "pending" | "active" | "rejected" | "expired") {
  return invoke<{ message: string; status: string; updated: number }>("admin_bulk_update_job_status", { ids: jobIds, status });
}

export function adminListSources(page: { limit?: number; offset?: number } = {}) {
  const payload: Record<string, number> = {};
  if (page.limit != null) payload.limit = page.limit;
  if (page.offset != null) payload.offset = page.offset;
  return invoke<{ sources: Array<Record<string, any>> } & PageInfo>("admin_list_sources", payload);
}

export interface JobAutomationSettings {
  enabled: boolean;
  schedule_time: string;
  timezone: string;
  last_scheduled_date: string | null;
  last_started_at: string | null;
  last_completed_at: string | null;
  last_queued_count: number;
  last_error: string | null;
}

/** Free-plan API usage per provider and the coming week's planned searches. */
export interface FreePlanOverview {
  usage: Record<string, Array<{ window: string; used: number; limit: number }>>;
  upcoming: Array<{ date: string; adzuna: Array<{ city: string; roles: string[] }>; jsearch: string[]; prlabs?: string[] }>;
}

export function adminGetAutomation() {
  return invoke<{ automation: JobAutomationSettings; free_plan?: FreePlanOverview | null }>("admin_get_automation");
}

export function adminUpdateAutomation(enabled: boolean) {
  return invoke<{ automation: JobAutomationSettings }>("admin_update_automation", { enabled });
}

export function adminRunSource(sourceId: number) {
  return invoke<{ message: string; run_id: number; queued: boolean }>("admin_run_source", { source_id: sourceId });
}

export interface IngestionRun {
  id: number;
  source_id: number;
  source_name: string;
  status: "queued" | "running" | "completed" | "failed";
  fetched_count: number;
  inserted_count: number;
  updated_count: number;
  rejected_count: number;
  expired_count: number;
  error_message: string | null;
  queued_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export function adminListRuns(page: { limit?: number; offset?: number } = {}) {
  const payload: Record<string, number> = {};
  if (page.limit != null) payload.limit = page.limit;
  if (page.offset != null) payload.offset = page.offset;
  return invoke<{ runs: IngestionRun[] } & PageInfo>("admin_list_runs", payload);
}

export interface QueueCollectionResult {
  message: string;
  ready: boolean;
  source_count: number;
  queued_count: number;
  already_queued_count: number;
  queued: Array<{ source_id: number; source_name: string; run_id: number }>;
  already_queued: Array<{ source_id: number; source_name: string; run_id: number }>;
}

export function adminGreenhouseCompanies() {
  return invoke<{ companies: Array<Record<string, any>> }>("admin_greenhouse_companies");
}

export function adminGreenhouseSync() {
  return invoke<{ message: string; companies: number }>("admin_greenhouse_sync");
}

export function adminGreenhouseRun() {
  return invoke<QueueCollectionResult>("admin_greenhouse_run");
}

export function adminApifyStatus() {
  return invoke<{ ready: boolean; reason: string }>("admin_apify_status");
}

export interface ApifyActor {
  platform: string;
  source_id: number | null;
  actor_id: string;
  configured: boolean;
  status: string;
  last_run_at: string | null;
  last_error: string | null;
  last_fetched_count: number | null;
}

export function adminApifyActors() {
  return invoke<{ actors: ApifyActor[] }>("admin_apify_actors");
}

/** Manual only — never scheduled. Omit `platform` to run every enabled actor. */
export function adminApifyRun(platform?: string) {
  return invoke<QueueCollectionResult>("admin_apify_run", platform ? { platform } : {});
}

export function adminTnCoverage() {
  return invoke<Record<string, any>>("admin_tn_coverage");
}

export function adminAdzunaStatus() {
  return invoke<{ ready: boolean; enabled: boolean; configured: boolean; queries_count: number; reason: string }>(
    "admin_adzuna_status"
  );
}

export function adminAdzunaRun() {
  return invoke<QueueCollectionResult>("admin_adzuna_run");
}

export function adminJSearchStatus() {
  return invoke<{ ready: boolean; enabled: boolean; configured: boolean; queries_count: number; reason: string }>(
    "admin_jsearch_status"
  );
}

export function adminJSearchRun() {
  return invoke<QueueCollectionResult>("admin_jsearch_run");
}

export function adminPRLabsStatus() {
  return invoke<{
    ready: boolean; enabled: boolean; configured: boolean; queries_count: number; calls_left_today: number; reason: string;
  }>("admin_prlabs_status");
}

export function adminPRLabsRun() {
  return invoke<QueueCollectionResult>("admin_prlabs_run");
}

export interface JobTokenSettings {
  free_daily_feed_limit: number;
  free_daily_chat_turns: number;
  tokens_per_extra_feed: number;
  tokens_per_chat_turn: number;
}

export function adminGetTokenSettings() {
  return invoke<{ token_settings: JobTokenSettings }>("admin_get_token_settings");
}

export function adminUpdateTokenSettings(settings: Partial<JobTokenSettings>) {
  return invoke<{ message: string; token_settings: JobTokenSettings }>("admin_update_token_settings", settings);
}

export function adminPruneJobs(maxAgeDays = 30) {
  return invoke<{ message: string; expired_count: number; deleted_count: number }>("admin_prune_jobs", {
    max_age_days: maxAgeDays,
  });
}


/** A job added by hand on the admin page; active at once and matched to learners like a fetched one. */
export interface ManualJobInput {
  title: string; company: string; apply_url: string;
  location?: string; work_mode?: string; employment_type?: string; category?: string;
  description?: string; skills?: string; salary_text?: string;
  experience_min?: string; experience_max?: string; expires_at?: string;
}
export function adminCreateJob(job: ManualJobInput) {
  return invoke<{ message: string; id: number }>("admin_create_job", job as unknown as Record<string, unknown>);
}
