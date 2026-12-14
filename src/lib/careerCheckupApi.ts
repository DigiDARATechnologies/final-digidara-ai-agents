/** Job Readiness checkup: the public checkup (/check-your-job-readiness) and its admin
 * dashboard (/ai-dashboard). Public calls need no account; admin calls carry the
 * signed-in admin's token and the server refuses anyone else. */
import { sessionToken } from "./session";

const RAW_BASE = import.meta.env.VITE_GATEWAY_API_URL !== undefined ? import.meta.env.VITE_GATEWAY_API_URL : "http://127.0.0.1:8100";
const BASE = String(RAW_BASE).replace(/\/$/, "") + "/career-checkup";

export interface Option { id: string; text: string }
export interface Question { id: string; area: string; text: string; options: Option[] }
export interface CheckupConfig {
  version: string;
  areas: { key: string; label: string }[];
  questions: Question[];
  proof: { id: string; text: string; options: Option[] }[];
  worries: { key: string; label: string }[];
  years: string[];
  bands: { key: string; label: string; min: number }[];
}
export interface Profile {
  name: string; mobile: string; email: string; college: string; degree: string; year: string;
  target_role: string; city: string; worry: string; source: string;
}
export interface Report {
  ref: string; name: string; target_role: string; total: number; band: string; band_label: string;
  areas: { key: string; label: string; score: number }[];
  strengths: string[]; priorities: string[];
  reality: { area: string; kind: "overrated" | "underrated"; text: string }[];
  proof: { id: string; text: string; correct: boolean; explain: string }[];
  proof_correct: number; proof_total: number;
  summary: string; next_step: string; actions: string[]; plan: string[];
  agents: { id: string; name: string; url: string; why: string }[];
  created_at: string | null;
  view_token?: string;
}

async function errorText(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) return "Please check your answers and try again.";
  } catch { /* not JSON */ }
  if (res.status === 429) return "Too many attempts. Please try again later.";
  if (res.status === 401 || res.status === 403) return "Please sign in with an admin account.";
  return `Something went wrong (${res.status}). Please try again.`;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(await errorText(res));
  return res.json() as Promise<T>;
}

export const fetchConfig = () => fetch(`${BASE}/config`).then((r) => json<CheckupConfig>(r));

export const submitCheckup = (body: {
  profile: Profile; answers: Record<string, string>; proof: Record<string, string>;
  consent: { age_confirmed: boolean; contact: boolean; channels: string[] };
}) => fetch(`${BASE}/submit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  .then((r) => json<Report>(r));

export const fetchReport = (ref: string, token: string) =>
  fetch(`${BASE}/r/${encodeURIComponent(ref)}?t=${encodeURIComponent(token)}`).then((r) => json<Report>(r));

export const reportPdfUrl = (ref: string, token: string) =>
  `${BASE}/r/${encodeURIComponent(ref)}/pdf?t=${encodeURIComponent(token)}`;

// ── Admin ──────────────────────────────────────────────────────────────────
export interface Filters {
  q?: string; band?: string; year?: string; college?: string; source?: string; lead_status?: string;
  leads?: boolean; min_score?: string; max_score?: string; date_from?: string; date_to?: string;
}
export interface Stats {
  completed: number; avg_score: number; leads: number; ai_reports: number;
  bands: { key: string; label: string; count: number }[];
  areas: { key: string; label: string; avg: number }[];
  weakest_area: string | null;
  top_colleges: { college: string; count: number }[];
  worries: { label: string; count: number }[];
  daily: { date: string; count: number }[];
}
export interface Row {
  ref: string; name: string; mobile: string; email: string; college: string; degree: string; year: string;
  target_role: string; city: string; total: number; band: string; band_label: string;
  contact_consent: boolean; lead_status: string; source: string; created_at: string | null;
}
export interface RowList { total: number; page: number; limit: number; rows: Row[]; filters: { colleges: string[]; sources: string[] } }
export interface Detail extends Row {
  worry: string; age_confirmed: boolean; consent_channels: string[]; admin_note: string; ai_generated: boolean;
  question_version: string;
  questions: { id: string; area: string; question: string; answer: string; points: number; max: number }[];
  proof: { id: string; area: string; question: string; answer: string; correct_answer: string; correct: boolean }[];
  report: Report;
}

function qs(f: Filters, extra: Record<string, string | number> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) {
    if (v === undefined || v === "" || v === false) continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

function auth(): HeadersInit {
  const token = sessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const adminStats = (f: Filters) => fetch(`${BASE}/admin/stats${qs(f)}`, { headers: auth() }).then((r) => json<Stats>(r));
export const adminList = (f: Filters, page: number) =>
  fetch(`${BASE}/admin/list${qs(f, { page, limit: 25 })}`, { headers: auth() }).then((r) => json<RowList>(r));
export const adminDetail = (ref: string) =>
  fetch(`${BASE}/admin/r/${encodeURIComponent(ref)}`, { headers: auth() }).then((r) => json<Detail>(r));
export const adminUpdate = (ref: string, body: { lead_status?: string; admin_note?: string }) =>
  fetch(`${BASE}/admin/r/${encodeURIComponent(ref)}`, {
    method: "PATCH", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).then((r) => json<Detail>(r));
export const adminDelete = (ref: string) =>
  fetch(`${BASE}/admin/r/${encodeURIComponent(ref)}`, { method: "DELETE", headers: auth() }).then((r) => json<{ deleted: boolean }>(r));

/** Downloads a file the admin API serves (it needs the token, so a plain link won't do). */
export async function adminDownload(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`${BASE}/admin/${path}`, { headers: auth() });
  if (!res.ok) throw new Error(await errorText(res));
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const adminPdfPath = (ref: string, full = true) => `r/${encodeURIComponent(ref)}/pdf?full=${full}`;
export const adminExportPath = (f: Filters) => `export.csv${qs(f)}`;
export const adminZipPath = (f: Filters) => `pdfs.zip${qs(f)}`;
