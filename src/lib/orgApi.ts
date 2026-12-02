/** Organizations as a SaaS product: platform-created organizations, class
 * join codes, and the organization admin's analytics and drill-down
 * (orchestrator app/organizations: service, classes, insights). */
import { sessionToken } from "./session";
import type { Accessibility } from "./accessibility";
import type { Band, LevelId, LearnerProfile, AgentLevel, OrgMember } from "./learnerApi";

const RAW_BASE = import.meta.env.VITE_GATEWAY_API_URL !== undefined ? import.meta.env.VITE_GATEWAY_API_URL : "http://127.0.0.1:8100";
const BASE = RAW_BASE.endsWith("/") ? RAW_BASE.slice(0, -1) : RAW_BASE;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken() || ""}`, ...init?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : Array.isArray(body.detail) ? body.detail[0]?.msg : null;
    throw new Error(detail || "Something went wrong. Please try again.");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export type ClassKind = "department" | "year" | "section";
export const CLASS_KINDS: ClassKind[] = ["department", "year", "section"];
export const CLASS_LABELS: Record<ClassKind, string> = { department: "Department", year: "Year", section: "Section" };
export type ClassOptions = Record<ClassKind, string[]>;
export type ClassFields = Partial<Record<ClassKind, string | null>>;

export interface JoinPreview {
  organization: { name: string; kind: string };
  code: { label: string } & ClassFields;
  options: ClassOptions;
}

export interface JoinCode {
  id: string;
  code: string;
  label: string;
  department: string | null;
  year: string | null;
  section: string | null;
  active: boolean;
  members: number;
  created_at: string | null;
}

export interface OrgFilters {
  department?: string;
  year?: string;
  section?: string;
  code_id?: string;
  band?: Band;
  agent?: string;
  level?: LevelId;
  status?: "active" | "inactive" | "not_signed_in";
  search?: string;
  /** The staff in charge: their user id, or "none" for students with no staff. */
  staff?: string;
}

export interface LearnerBrief {
  member_id: string;
  name: string;
  email: string;
  department: string | null;
  year: string | null;
  section: string | null;
  readiness: number | null;
  last_active_at: string | null;
}

export interface GroupStat {
  name: string;
  learners: number;
  average_readiness: number | null;
  bands: Partial<Record<Band, number>>;
}

export interface OrgAnalytics {
  totals: { learners: number; sharing: number; signed_in: number; active_7d: number; inactive_14d: number; average_readiness: number | null };
  bands: Partial<Record<Band, number>>;
  levels: Record<string, Record<LevelId, number>>;
  breakdown: Record<ClassKind, GroupStat[]>;
  usage_30d: Record<string, number>;
  active_trend: { date: string; active_learners: number }[];
  top: LearnerBrief[];
  needs_attention: LearnerBrief[];
  inactive: LearnerBrief[];
  band_labels: Record<string, string>;
  level_labels: Record<LevelId, string>;
  agent_labels: Record<string, string>;
}

export interface MemberArea {
  score: number | null;
  status: string;
  level: LevelId;
  level_progress: number | null;
  level_scores: Partial<Record<LevelId, number>>;
  levels_completed: LevelId[];
  quality_score: number | null;
  /** false: no levels (Resume); `score` is its own result. */
  leveled?: boolean;
}

export interface MemberDetail {
  member: { member_id: string; user_id: string; name: string; email: string; mobile: string; external_id: string | null; joined_at: string | null } & ClassFields;
  profile: LearnerProfile;
  levels: AgentLevel[];
  role_history: { role: string; skills?: string[] }[];
  readiness: null | { overall: number | null; band: Band; band_label: string; computed_at: string; areas: Record<string, MemberArea>; next_steps: string[] };
  readiness_history: { overall: number | null; band: Band; computed_at: string }[];
  activity: { agent_name: string; requests: number; last_at: string | null }[];
  conversations: { id: string; agent_id: string; title: string; messages: number; updated_at: string | null }[];
  memories: { text: string; kind?: string; created_at?: string }[];
  career_plan: { headline?: string; summary?: string } | null;
}

export interface Transcript {
  id: string;
  agent_id: string;
  title: string;
  messages: { role: string; content: string; time: string; created_at: string | null }[];
}

export interface AccessEntry { viewer: string; subject: string; action: string; target: string; at: string | null }

/** Coins SkillDARA gives once to each admin, staff login and student of an organization (0: none). */
export interface OrgCoins { admin_coins: number; staff_coins: number; student_coins: number }

export interface PlatformOrg extends Partial<OrgCoins> {
  id: string;
  name: string;
  kind: string;
  join_code?: string;
  member_limit: number;
  member_count: number | null;
  status: "active" | "suspended";
  created_at: string | null;
  active_codes: number;
  /** Agent calls per minute for the whole organization; 0 = the platform default. */
  calls_per_minute?: number;
  /** The university this college is under. */
  parent_id?: string | null;
  /** Its own address: <slug>.skilldara.com; null until set. */
  slug?: string | null;
  /** The seat licence that applies now ("none": never bought). */
  licence?: { state: "none" | "active" | "grace" | "expired"; seats: number | null; ends_at: string | null; students: number };
  admins: { name: string; email: string }[];
}

export interface PlatformCreateResult {
  organization: PlatformOrg;
  admin: { name: string; email: string; status: "created" | "attached"; temporary_password: string | null; coins?: number };
}

function query(filters: OrgFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const previewJoinCode = (code: string) => request<JoinPreview>(`/organizations/join-code/${encodeURIComponent(code.trim().toUpperCase())}`);
export const joinWithClass = (code: string, fields: ClassFields) =>
  request<{ membership: unknown; pending?: PendingRequest | null } & Record<string, unknown>>("/organizations/join", json("POST", { join_code: code.trim(), ...fields }));

export const fetchCodes = (orgId: string) => request<JoinCode[]>(`/organizations/${orgId}/codes`);
export const createCode = (orgId: string, body: { label?: string } & ClassFields) => request<JoinCode>(`/organizations/${orgId}/codes`, json("POST", body));
export const setCodeActive = (orgId: string, codeId: string, active: boolean) =>
  request<JoinCode>(`/organizations/${orgId}/codes/${codeId}`, json("PATCH", { active }));
export const fetchOptions = (orgId: string) => request<ClassOptions>(`/organizations/${orgId}/options`);
export const addOption = (orgId: string, kind: ClassKind, value: string) => request<ClassOptions>(`/organizations/${orgId}/options`, json("POST", { kind, value }));

export const fetchAnalytics = (orgId: string, filters: OrgFilters) => request<OrgAnalytics>(`/organizations/${orgId}/analytics${query(filters)}`);
export const fetchFilteredMembers = (orgId: string, filters: OrgFilters) => request<OrgMember[]>(`/organizations/${orgId}/members${query(filters)}`);
export const fetchMemberDetail = (orgId: string, memberId: string) => request<MemberDetail>(`/organizations/${orgId}/members/${memberId}/detail`);
export const fetchMemberConversation = (orgId: string, memberId: string, conversationId: string) =>
  request<Transcript>(`/organizations/${orgId}/members/${memberId}/conversations/${encodeURIComponent(conversationId)}`);
export const fetchAccessLog = (orgId: string) => request<AccessEntry[]>(`/organizations/${orgId}/access-log`);
export const fetchMyAccessLog = () => request<AccessEntry[]>("/organizations/me/access-log");
export const updateMemberClass = (orgId: string, memberId: string, fields: ClassFields) =>
  request<void>(`/organizations/${orgId}/members/${memberId}`, json("PATCH", fields));

export const fetchPlatformOrgs = () => request<PlatformOrg[]>("/organizations/all");
export const platformCreateOrg = (body: { name: string; kind: string; admin_name: string; admin_email: string; member_limit: number } & Partial<OrgCoins>) =>
  request<PlatformCreateResult>("/organizations/platform", json("POST", body));
export const platformUpdateOrg = (orgId: string, body: { status?: "active" | "suspended"; member_limit?: number; name?: string; kind?: string; calls_per_minute?: number; parent_id?: string } & Partial<OrgCoins>) =>
  request<PlatformOrg>(`/organizations/platform/${orgId}`, json("PATCH", body));
/** Removes the organization and releases its members; their accounts, coins and attempts stay. */
export const platformDeleteOrg = (orgId: string) =>
  request<{ deleted: string; name: string; members_released: number }>(`/organizations/platform/${orgId}`, { method: "DELETE" });
/** Gives the organization's coins to everyone already in it who has not had them yet. */
export const platformGiveCoins = (orgId: string) =>
  request<{ people: number; coins: number }>(`/organizations/platform/${orgId}/coins`, json("POST"));

export interface AssistantTurn { role: "user" | "assistant"; content: string; actions: string[]; created_at: string | null }

export const askAssistant = (orgId: string, message: string, filters: OrgFilters) =>
  request<{ reply: string; actions: string[]; tokens: number }>(`/organizations/${orgId}/assistant`, json("POST", {
    message,
    filters: Object.fromEntries(Object.entries(filters).filter(([key, value]) => value && ["department", "year", "section", "code_id", "band", "status"].includes(key))),
  }));
export const fetchAssistantHistory = (orgId: string) => request<AssistantTurn[]>(`/organizations/${orgId}/assistant/history`);
export const clearAssistant = (orgId: string) => request<void>(`/organizations/${orgId}/assistant/history`, json("DELETE"));

/** A learner's own request to join, waiting for staff approval. */
export interface PendingRequest { id: string; organization: { id: string; name: string } | null; requested_at: string | null }
export const fetchMyJoinRequest = () => request<{ pending: PendingRequest | null }>("/organizations/me/request");
export const cancelMyJoinRequest = () => request<void>("/organizations/me/request", json("DELETE"));

/** A staff member's class: department, degree, year, section, and whether they head that class. */
export interface StaffDetails { department: string; degree: string; year: string; section: string; class_head: boolean }
export interface StaffLogin extends Partial<StaffDetails> { member_id: string; user_id: string; name: string; email: string; role: "owner" | "admin" | "staff"; has_signed_in: boolean }
export interface AddStaffResult { name: string; email: string; status: "created" | "attached" | "made_staff"; temporary_password: string | null }
export const fetchStaff = (orgId: string) => request<StaffLogin[]>(`/organizations/${orgId}/staff`);
/** Owner or admin: put a student under a staff member (null: under none). */
export const assignStaff = (orgId: string, memberId: string, staffMemberId: string | null) =>
  request<{ staff_member_id: string | null }>(`/organizations/${orgId}/members/${memberId}/staff`, json("PUT", { staff_member_id: staffMemberId }));
export const addStaff = (orgId: string, body: { name: string; email: string } & Partial<StaffDetails>) =>
  request<AddStaffResult>(`/organizations/${orgId}/staff`, json("POST", body));
export const updateStaff = (orgId: string, memberId: string, body: StaffDetails) =>
  request<{ member_id: string } & StaffDetails>(`/organizations/${orgId}/staff/${memberId}`, json("PUT", body));

/** One student on the uploaded list and where they stand. */
export interface RosterEntry {
  id: string; name: string; email: string; mobile: string;
  status: "joined" | "waiting" | "not_signed_up" | "other_organization"; added_at: string | null;
  /** User id of whoever uploaded this row (a staff member, owner or admin). */
  uploaded_by?: string | null;
}
export interface RosterUploadResult {
  added: number; updated: number; joined: number; approved: number; invalid_count: number;
  invalid: { row: number; email: string; reason: string }[];
}
export interface JoinRequest {
  id: string; name: string; email: string; join_code: string | null; requested_at: string | null;
  department: string | null; year: string | null; section: string | null;
}
export const fetchRoster = (orgId: string) => request<RosterEntry[]>(`/organizations/${orgId}/roster`);
/** Corrects a student on the list (only the fields sent change). */
export const editRosterEntry = (orgId: string, entryId: string, body: { name?: string; email?: string; mobile?: string }) =>
  request<RosterEntry>(`/organizations/${orgId}/roster/${entryId}`, json("PATCH", body));
/** Adds one student by hand: email required, name and mobile optional. */
export const addRosterEntry = (orgId: string, body: { name: string; email: string; mobile: string }) =>
  request<RosterEntry>(`/organizations/${orgId}/roster`, json("POST", body));
export const removeRosterEntry = (orgId: string, entryId: string) => request<void>(`/organizations/${orgId}/roster/${entryId}`, json("DELETE"));
export async function uploadRoster(orgId: string, file: File): Promise<RosterUploadResult> {
  const form = new FormData();
  form.append("file", file);
  // No Content-Type: the browser sets the multipart boundary itself.
  const response = await fetch(`${BASE}/organizations/${orgId}/roster/upload`, {
    method: "POST", body: form, headers: { Authorization: `Bearer ${sessionToken() || ""}` },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : "The file could not be uploaded. Please try again.");
  }
  return response.json();
}
/** Downloads the example student list (Name, Mobile, Email) as an Excel file. */
export async function downloadRosterTemplate(orgId: string): Promise<void> {
  const response = await fetch(`${BASE}/organizations/${orgId}/roster/template`, { headers: { Authorization: `Bearer ${sessionToken() || ""}` } });
  if (!response.ok) throw new Error("The template could not be downloaded. Please try again.");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "skilldara-student-list-template.xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fetchJoinRequests = (orgId: string) => request<JoinRequest[]>(`/organizations/${orgId}/requests`);
export const decideJoinRequest = (orgId: string, requestId: string, approve: boolean) =>
  request<void>(`/organizations/${orgId}/requests/${requestId}`, json("POST", { approve }));

// --- seat licences (orchestrator organizations/licences.py) -----------------

/** One licence a college bought. Amounts are in paise; `total` includes GST. */
export interface OrgLicence {
  id: string; seats: number; months: number; coins_per_seat: number;
  seat_price: number; subtotal: number; gst: number; total: number;
  status: "pending" | "paid"; paid_online: boolean; payment_id: string | null; reference: string | null;
  starts_at: string | null; ends_at: string | null; created_at: string | null;
}
export interface LicencePrices {
  /** Paise per seat before GST, keyed by months ("6", "12"). */
  seat_price: Record<string, number>;
  coins_per_seat: number; gst_percent: number; min_seats: number; negotiated: boolean;
}
/** "none": never bought (no seat limit, no college coins); "grace": ended, still running for a few days. */
export interface LicenceView {
  state: "none" | "active" | "grace" | "expired";
  current: OrgLicence | null; valid_until: string | null; grace_until: string | null;
  students: number; seats: number | null; prices: LicencePrices; history: OrgLicence[];
}
export interface LicenceQuote {
  seats: number; months: number; seat_price: number; subtotal: number; gst: number; total: number; coins_per_seat: number; currency: string;
}
export interface LicenceOrder {
  key_id: string; order_id: string; amount: number; currency: string; name: string;
  prefill?: { name: string; email: string; contact: string }; readonly?: { email?: boolean };
}
export const fetchLicence = (orgId: string) => request<LicenceView>(`/organizations/${orgId}/licence`);
export const quoteLicence = (orgId: string, seats: number, months: number) =>
  request<LicenceQuote>(`/organizations/${orgId}/licence/quote`, json("POST", { seats, months }));
export const orderLicence = (orgId: string, seats: number, months: number, gstin?: string) =>
  request<LicenceOrder>(`/organizations/${orgId}/licence/order`, json("POST", gstin ? { seats, months, gstin } : { seats, months }));
export const fetchPlatformLicence = (orgId: string) => request<LicenceView>(`/organizations/platform/${orgId}/licence`);
export const platformRecordLicence = (orgId: string, body: { seats: number; months: number; reference: string; seat_price?: number }) =>
  request<OrgLicence>(`/organizations/platform/${orgId}/licences`, json("POST", body));
export const platformLicencePrices = (orgId: string, body: { price_6m?: number | null; price_12m?: number | null; coins_per_seat?: number | null }) =>
  request<LicenceView>(`/organizations/platform/${orgId}/licence-prices`, json("PUT", body));

// --- the college's address, look and ways in (organizations/branding.py) ----

/** What a college's login page shows anyone. */
export interface CollegePage {
  slug: string; name: string; kind: string; brand_color: string | null; welcome_text: string | null; has_logo: boolean;
  /** collegeFonts.ts id; null: SkillDARA's own. */
  font_family?: string | null;
  /** Applied on the college subdomain only (lib/accessibility.ts). */
  accessibility?: Accessibility | null;
  /** Students with the college's email domain can join in one click. */
  email_join: boolean;
}
/** member: already in it; email: one click with their college email; code: needs a join code; full: no seat left. */
/** not_listed: their email is on no staff list yet, so no join code can let them in. */
export interface CollegeOffer {
  organization_id: string; name: string; slug: string; state: "member" | "other_organization" | "email" | "code" | "full" | "not_listed";
  email?: string | null; email_verified?: boolean;
}
export interface CollegeSettings {
  slug: string | null; brand_color: string | null; font_family?: string | null; welcome_text: string | null; email_domains: string[];
  /** null: every agent. */
  enabled_agents: string[] | null;
  accessibility?: Accessibility | null;
  all_agents: { id: string; name: string }[];
  has_logo: boolean;
}
export const fetchCollegePage = (slug: string) => request<CollegePage>(`/organizations/public/${encodeURIComponent(slug)}`);
export const collegeLogoUrl = (slug: string) => `${BASE}/organizations/public/${encodeURIComponent(slug)}/logo`;
export const fetchCollegeOffer = (slug: string) => request<CollegeOffer>(`/organizations/offer/${encodeURIComponent(slug)}`);
export const joinCollegeByEmail = (slug: string) => request<unknown>("/organizations/join-by-email", json("POST", { slug }));
export const fetchCollegeSettings = (orgId: string) => request<CollegeSettings>(`/organizations/${orgId}/branding`);
export const saveCollegeSettings = (orgId: string, body: Partial<Omit<CollegeSettings, "all_agents" | "has_logo">> & { logo?: string }) =>
  request<CollegeSettings>(`/organizations/${orgId}/branding`, json("PUT", body));

// --- reports, university view, export (organizations/reports.py) -----------

export interface ReportGroup { name: string; learners: number; average_readiness: number | null; bands: Record<string, number> }
export interface CollegeReport {
  organization: { id: string; name: string; kind: string };
  generated_at: string;
  totals: { learners: number; sharing: number; signed_in: number; active_7d: number; inactive_14d: number; average_readiness: number | null };
  bands: Record<string, number>; band_labels: Record<string, string>;
  by_department: ReportGroup[]; by_year: ReportGroup[];
  weakest_areas: { agent: string; label: string; learners: number; average: number }[];
  top_gaps: { gap: string; learners: number }[];
  usage_month: { since: string; calls: number; coins: number; by_agent: { agent: string; label: string; calls: number; coins: number }[] };
  licence: { state: "none" | "active" | "grace" | "expired"; seats: number | null; students: number; valid_until: string | null };
}
/** A university's colleges, in totals only (no student names). */
export interface UniversityColleges {
  organization: { id: string; name: string };
  colleges: {
    id: string; name: string; status: string; totals: CollegeReport["totals"]; bands: Record<string, number>;
    weakest_areas: CollegeReport["weakest_areas"]; usage_month: { calls: number; coins: number }; licence: CollegeReport["licence"];
  }[];
  band_labels: Record<string, string>;
}
export const fetchCollegeReport = (orgId: string) => request<CollegeReport>(`/organizations/${orgId}/report`);
export const fetchUniversityColleges = (orgId: string) => request<UniversityColleges>(`/organizations/${orgId}/colleges`);

/** Saves a file the server sends (the PDF report or the data export); returns its name. */
async function download(path: string, fallback: string): Promise<string> {
  const response = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${sessionToken() || ""}` } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : "Could not download the file.");
  }
  const filename = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") || "")?.[1] || fallback;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
  return filename;
}
export const downloadCollegeReport = (orgId: string) => download(`/organizations/${orgId}/report.pdf`, "skilldara-report.pdf");
export const downloadCollegeExport = (orgId: string) => download(`/organizations/${orgId}/export`, "skilldara-export.zip");
