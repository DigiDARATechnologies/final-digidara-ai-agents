/** Hiring partners (/hire): companies that collaborate with SkillDARA to hire its
 * job-ready learners. Partner sessions are separate from learner sessions and
 * live under their own storage key; learner and admin calls carry the learner's
 * own token (sessionToken). */
import { sessionToken } from "./session";

const RAW_BASE = import.meta.env.VITE_GATEWAY_API_URL !== undefined ? import.meta.env.VITE_GATEWAY_API_URL : "http://127.0.0.1:8100";
const BASE = String(RAW_BASE).replace(/\/$/, "") + "/hiring";
const PARTNER_TOKEN_KEY = "skilldara_partner_token";

export interface HiringConfig {
  min_readiness: number;
  company_sizes: string[];
  employment_types: { key: string; label: string }[];
}

export interface PartnerRequestInput {
  company_name: string; website: string; industry: string; company_size: string; city: string;
  contact_name: string; designation: string; email: string; phone: string;
  roles: string; openings: number | null; skills: string[]; employment_types: string[]; locations: string;
  message: string; agree: boolean; nickname: string;
}

export interface Partner {
  id: string; company_name: string; username: string; contact_name: string; email: string; phone: string;
  website: string; industry: string; status: "active" | "suspended"; last_login_at: string | null; created_at: string | null;
  min_readiness?: number;
}

export type Band = "job_ready" | "almost_ready" | "developing" | "not_ready" | "not_started";

export interface AreaSummary { key: string; label: string; score: number | null; status: string; weight: number }

export interface TalentCard {
  id: string; name: string; avatar?: string | null; college: string | null; department: string | null; year: string | null;
  target_role: string; degree: string; experience: string; skills: string[]; member_since: string | null;
  score: number; band: Band; band_label: string; areas: AreaSummary[]; strengths: string[];
  assessed: number; total_areas: number; updated_at: string | null; shortlisted: boolean; interview_requested: boolean;
}

export interface PoolStats {
  total: number; average: number | null; job_ready: number; colleges: number; shortlisted: number;
  distribution: { label: string; count: number }[];
  top_roles: { label: string; count: number }[];
}

export interface TalentPage {
  min_readiness: number; total: number; page: number; limit: number; students: TalentCard[];
  stats: PoolStats; facets: { roles: string[]; colleges: string[]; skills: string[] };
}

export interface DetailArea {
  key: string; label: string; weight: number; score: number | null; status: string; level: string | null;
  levels_completed: string[]; strengths: string[]; gaps: string[]; activity_count: number; last_activity_at: string | null;
  recent: { date: string; title?: string; level?: string; status?: string; score?: number }[];
}

export interface StudentDetail extends Omit<TalentCard, "areas"> {
  avatar: string | null; areas: DetailArea[];
  resume: {
    projects: { title: string; description?: string; skills?: string[]; score?: number }[];
    certifications: { name: string; issuer?: string; date?: string }[];
    achievements: { title: string; description?: string }[];
  };
  history: { overall: number; band: string; computed_at: string }[];
  min_readiness: number;
}

export interface TalentQuery {
  q?: string; role?: string; college?: string; skill?: string; min_score?: number | null;
  sort?: "score" | "recent" | "name"; shortlisted?: boolean; page?: number; limit?: number;
}

/* ── Partner session ─────────────────────────────────────────────────────── */

export function partnerToken(): string | null {
  try { return localStorage.getItem(PARTNER_TOKEN_KEY); } catch { return null; }
}

export function setPartnerToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(PARTNER_TOKEN_KEY, token);
    else localStorage.removeItem(PARTNER_TOKEN_KEY);
  } catch { /* storage blocked: the session lasts until the tab closes */ }
}

/** Thrown when the partner session is missing or has ended, so the portal can show the login. */
export class SessionEnded extends Error {}

async function errorText(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) return "Please check the highlighted details and try again.";
  } catch { /* not JSON */ }
  if (res.status === 429) return "Too many attempts. Please wait a minute and try again.";
  return `Something went wrong (${res.status}). Please try again.`;
}

async function call<T>(path: string, init: RequestInit = {}, token: string | null = null): Promise<T> {
  const headers: Record<string, string> = { ...(init.body ? { "Content-Type": "application/json" } : {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers });
  } catch {
    throw new Error("We couldn't reach SkillDARA. Check your connection and try again.");
  }
  if (!res.ok) {
    const message = await errorText(res);
    if (res.status === 401 && token && token === partnerToken()) throw new SessionEnded(message);
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

const partnerCall = <T>(path: string, init: RequestInit = {}) => call<T>(path, init, partnerToken());

/* ── Public ──────────────────────────────────────────────────────────────── */

export const fetchHiringConfig = () => call<HiringConfig>("/config");

export const submitPartnerRequest = (body: PartnerRequestInput) =>
  call<{ id: string; status: string }>("/requests", { method: "POST", body: JSON.stringify(body) });

export async function partnerLogin(username: string, password: string): Promise<Partner> {
  const result = await call<{ access_token: string; partner: Partner }>("/login", {
    method: "POST", body: JSON.stringify({ username, password }),
  });
  setPartnerToken(result.access_token);
  return result.partner;
}

/* ── Partner ─────────────────────────────────────────────────────────────── */

export const fetchPartner = () => partnerCall<Partner>("/me");

export async function changePartnerPassword(current_password: string, new_password: string): Promise<void> {
  const result = await partnerCall<{ access_token: string }>("/me/password", {
    method: "POST", body: JSON.stringify({ current_password, new_password }),
  });
  setPartnerToken(result.access_token);
}

export function fetchTalent(query: TalentQuery): Promise<TalentPage> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    params.set(key, String(value));
  }
  return partnerCall<TalentPage>(`/talent?${params.toString()}`);
}

export const fetchStudent = (id: string) => partnerCall<StudentDetail>(`/talent/${encodeURIComponent(id)}`);

export const setShortlisted = (id: string, on: boolean) =>
  partnerCall<{ shortlisted: boolean }>(`/talent/${encodeURIComponent(id)}/shortlist`, { method: on ? "PUT" : "DELETE" });

export const requestInterview = (id: string, role: string, message: string) =>
  partnerCall<{ interview_requested: boolean }>(`/talent/${encodeURIComponent(id)}/interview`, {
    method: "POST", body: JSON.stringify({ role, message }),
  });

/* ── Learner ─────────────────────────────────────────────────────────────── */

export interface HiringVisibility { hidden: boolean; score: number | null; min_readiness: number; eligible: boolean }

export const fetchHiringVisibility = () => call<HiringVisibility>("/visibility", {}, sessionToken());
export const setHiringHidden = (hidden: boolean) =>
  call<HiringVisibility>("/visibility", { method: "PUT", body: JSON.stringify({ hidden }) }, sessionToken());

/* ── Admin (SkillDARA team) ──────────────────────────────────────────────── */

export interface PartnerRequestRow {
  id: string; company_name: string; website: string; industry: string; company_size: string; city: string;
  contact_name: string; designation: string; email: string; phone: string; roles: string; openings: number | null;
  skills: string[]; employment_types: string[]; locations: string; message: string;
  status: "pending" | "approved" | "rejected"; emailed: boolean; admin_note: string; reviewed_at: string | null;
  partner_id: string | null; created_at: string | null;
}
export interface PartnerRow extends Partner { shortlisted: number; interview_requests: number }
export interface IssuedLogin { username: string; password: string; emailed: boolean }

const adminCall = <T>(path: string, init: RequestInit = {}) => call<T>(`/admin${path}`, init, sessionToken());

export const fetchPartnerRequests = (status = "") =>
  adminCall<{ requests: PartnerRequestRow[]; counts: Record<"pending" | "approved" | "rejected", number> }>(
    `/requests${status ? `?status=${encodeURIComponent(status)}` : ""}`);
export const approvePartnerRequest = (id: string, username = "") =>
  adminCall<IssuedLogin & { partner: Partner }>(`/requests/${encodeURIComponent(id)}/approve`, {
    method: "POST", body: JSON.stringify({ username }),
  });
export const rejectPartnerRequest = (id: string, note = "") =>
  adminCall<PartnerRequestRow>(`/requests/${encodeURIComponent(id)}/reject`, { method: "POST", body: JSON.stringify({ note }) });
export const fetchPartners = () => adminCall<{ partners: PartnerRow[] }>("/partners");
export const resetPartnerPassword = (id: string) =>
  adminCall<IssuedLogin>(`/partners/${encodeURIComponent(id)}/reset-password`, { method: "POST" });
export const setPartnerActive = (id: string, active: boolean) =>
  adminCall<Partner>(`/partners/${encodeURIComponent(id)}/status`, { method: "PUT", body: JSON.stringify({ active }) });
