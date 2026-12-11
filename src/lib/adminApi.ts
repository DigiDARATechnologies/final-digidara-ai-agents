/** Client for the orchestrator's platform admin API (`/platform-admin/*`). Every call
 * carries the signed-in account's token; the server refuses anyone who is not an admin. */
import { sessionToken } from "./session";
const RAW_BASE = (import.meta.env.VITE_GATEWAY_API_URL !== undefined ? import.meta.env.VITE_GATEWAY_API_URL : "http://127.0.0.1:8100");
const BASE = RAW_BASE.endsWith("/") ? RAW_BASE.slice(0, -1) : RAW_BASE;

export interface AgentUsage { agent_id: string; chats: number; users: number; messages: number; last_active: string | null }
export interface Overview {
  generated_at: string;
  users: { total: number; new_7d: number; new_30d: number; admins: number };
  revenue: {
    currency: string; total: number; last_30d: number; last_7d: number; paid_count: number; paying_customers: number;
    by_status: Record<string, number>; by_plan: { plan_id: string; label: string; count: number; amount: number }[];
    daily: { date: string; amount: number; count: number }[];
  };
  /** Tokens are the real unit; the panels show the `*_points` figures (each account at its own rate). */
  tokens: { outstanding_balance: number; credited_by_payments: number; users_out_of_tokens: number; outstanding_points: number; points_sold: number };
  activity: { conversations: number; messages: number; active_users_7d: number; by_agent: AgentUsage[] };
  agents: { registered: number; healthy: number };
  recent_signups: { id: string; name: string; email: string; created_at: string | null }[];
  recent_payments: { id: string; email: string; label: string; amount: number; status: string; created_at: string | null }[];
}
export interface AdminUserRow {
  id: string; name: string; email: string; mobile: string; is_admin: boolean; google: boolean; created_at: string | null;
  token_balance: number; points: number; paid_total: number; plan_name?: string; chats: number; agents_used: number; last_active: string | null;
}
export interface UserList { total: number; page: number; limit: number; users: AdminUserRow[] }
export interface UserPayment {
  id: string; label: string; plan_id: string; amount: number; currency: string; status: string; razorpay_order_id: string;
  razorpay_payment_id: string | null; created_at: string | null; paid_at: string | null; tokens: number; points: number;
}
export interface UserDetail {
  user: { id: string; name: string; email: string; mobile: string; is_admin: boolean; google: boolean; created_at: string | null; token_balance: number; points: number; consent_accepted_at: string | null; consent_policy_version: string | null; plan?: string; plan_name?: string; plan_expires_at?: string | null };
  /** Plans the admin can put this user on. */
  plans?: { id: string; name: string; points: number }[];
  totals: { paid: number; payments: number; paid_payments: number; tokens_bought: number; points_bought: number; conversations: number; messages: number };
  payments: UserPayment[];
  conversations: { id: string; agent_id: string; title: string; messages: number; pinned: boolean; created_at: string | null; updated_at: string | null; deleted: boolean }[];
  agent_progress: { agent_id: string; chat_id: string; step: string | null; updated_at: string | null }[];
  /** Every charge against the balance, newest first. */
  usage?: { agent_name: string; action: string; tokens: number; points: number; created_at: string | null }[];
  usage_by_agent?: { agent_name: string; uses: number; tokens: number; points: number }[];
}
export interface ConversationView { id: string; agent_id: string; title: string; messages: { role: string; content: string; time: string; created_at: string | null }[] }
export interface PaymentRow {
  id: string; user_id: string; email: string; name: string; label: string; amount: number; currency: string; status: string;
  razorpay_order_id: string; razorpay_payment_id: string | null; created_at: string | null; paid_at: string | null; tokens: number; points: number;
  method?: "razorpay" | "manual";
  /** What it is worth: the amount, or for a plan given by hand at 0, the plan's price + GST. */
  value?: number;
}
export type PaymentTotal = { count: number; amount: number };
export interface PaymentList {
  total: number; page: number; limit: number; summary: Record<string, PaymentTotal>;
  /** Paid money split by how it arrived: Razorpay checkout, or recorded by hand (no Razorpay payment id). */
  paid_by_method?: { razorpay: PaymentTotal; manual: PaymentTotal & { value?: number } };
  payments: PaymentRow[];
}
export interface RegistryAgent {
  agent_name: string; version: string; endpoint: string; description: string; owner: string; plan_tier: string; status: string;
  last_heartbeat: string | null; heartbeat_age_seconds: number | null; online: boolean; actions: string[];
}
export interface AgentList { agents: RegistryAgent[]; chat_usage: AgentUsage[] }

async function get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== "" && value !== undefined).map(([k, v]) => [k, String(v)])).toString();
  const response = await fetch(`${BASE}/platform-admin${path}${query ? `?${query}` : ""}`, {
    headers: { Authorization: `Bearer ${sessionToken() || ""}` },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : "The admin request failed.");
  }
  return response.json();
}

export const fetchOverview = () => get<Overview>("/overview");
export const fetchUsers = (params: { search?: string; sort?: string; page?: number; limit?: number }) => get<UserList>("/users", params as Record<string, string | number>);
export const fetchUserDetail = (id: string) => get<UserDetail>(`/users/${encodeURIComponent(id)}`);
export const fetchConversation = (userId: string, conversationId: string) =>
  get<ConversationView>(`/users/${encodeURIComponent(userId)}/conversations/${encodeURIComponent(conversationId)}`);
export type PaymentMethodFilter = "" | "razorpay" | "manual";
export const fetchPayments = (params: { status?: string; search?: string; method?: PaymentMethodFilter; page?: number; limit?: number }) =>
  get<PaymentList>("/payments", params as Record<string, string | number>);
/** Downloads every payment matching the filters as a CSV file. */
export async function downloadPaymentsCsv(params: { status?: string; search?: string; method?: PaymentMethodFilter }): Promise<void> {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
  const response = await fetch(`${BASE}/platform-admin/payments/export${query ? `?${query}` : ""}`, {
    headers: { Authorization: `Bearer ${sessionToken() || ""}` },
  });
  if (!response.ok) throw new Error("The export failed. Please try again.");
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "skilldara-payments.csv";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
export const fetchAgents = () => get<AgentList>("/agents");
export interface EnterpriseEnquiryRow {
  id: string; organization: string; organization_type: string; contact_name: string; email: string; phone: string;
  learners: number | null; city: string; message: string; emailed: boolean; created_at: string | null;
}
export interface TeamMessage { id: string; report_id: string | null; body: string; created_at: string | null; read_at: string | null }
export interface BossReportRow {
  id: string; category: string; agent_id: string; message: string; name: string; email: string; created_at: string | null;
  user_id?: string; status?: "open" | "solved"; solved_at?: string | null;
  /** Messages the team sent the learner about this report, oldest first. */
  replies?: TeamMessage[];
}
export interface BossReportsByUser { user_id: string; name: string; email: string; reports: number; open: number; agents: string[]; last_at: string | null }
export interface BossReportsByAgent { agent_id: string; reports: number; open: number; learners: number }
export const fetchBossReports = () => get<{
  repeated: { category: string; reports: number; learners: number }[]; reports: BossReportRow[];
  by_user?: BossReportsByUser[]; by_agent?: BossReportsByAgent[];
}>("/boss-reports");
async function send<T>(method: string, path: string, body: unknown): Promise<T> {
  const response = await fetch(`${BASE}/platform-admin${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken() || ""}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(typeof data.detail === "string" ? data.detail : "The admin request failed.");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
/** Erases the account as its owner's own deletion does; `confirmEmail` must be the account's email. */
/** Gives one user free coins (recorded as a manual, ₹0 payment). */
export const grantUserCoins = (id: string, coins: number) =>
  send<{ coins: number; points: number }>("POST", `/users/${encodeURIComponent(id)}/coins`, { coins });
/** Puts one user on a plan for free ("free" ends their plan), optionally with the plan's coins. */
export const setUserPlan = (id: string, plan: string, giveCoins: boolean) =>
  send<{ plan: string; plan_name: string; coins: number }>("PUT", `/users/${encodeURIComponent(id)}/plan`, { plan, give_coins: giveCoins });
export const deleteUser = (id: string, confirmEmail: string) =>
  send<void>("DELETE", `/users/${encodeURIComponent(id)}`, { confirm_email: confirmEmail });
/** Solved also messages the learner (`message`, or the standard note when empty). */
export const setBossReportStatus = (id: string, solved: boolean, message = "") =>
  send<{ id: string; status: "open" | "solved"; message: TeamMessage | null }>("PUT", `/boss-reports/${encodeURIComponent(id)}/status`, { solved, message });
export const messageBossReporter = (id: string, message: string) =>
  send<TeamMessage>("POST", `/boss-reports/${encodeURIComponent(id)}/messages`, { message });
export const fetchEnterpriseEnquiries = () => get<{ total: number; enquiries: EnterpriseEnquiryRow[] }>("/enterprise-enquiries");

/** The OpenAI account's credit against the tokens every user holds (admin only). */
export interface OpenAIPool {
  generated_at: string;
  status: "enough" | "short" | "not_set";
  balance_entry: { id: string; balance_usd: number; note: string; created_at: string } | null;
  /** "openai" = exact, from OpenAI's Costs API (OPENAI_ADMIN_KEY set); "estimate" = from tokens agents reported. */
  spend_source: "openai" | "estimate" | null;
  spent_usd: number; remaining_usd: number | null; available_tokens: number | null;
  allocated_tokens: number; users_holding_tokens: number; users_total: number;
  spare_tokens: number | null; shortfall_tokens: number | null; new_users_room: number | null;
  new_user_tokens: number; usd_per_million_tokens: number; support_email: string; exact_costs: boolean;
  last_alert_at: string | null; new_users_while_short: number;
  entries: { id: string; balance_usd: number; note: string; created_at: string | null }[];
  /** Tokens charged since the 1st of this month per college; organization_id null = learners on their own. */
  by_organization?: { organization_id: string | null; name: string; tokens: number; calls: number; usd: number }[];
  emailed?: boolean;
}
export interface OpenAIPoolUser {
  id: string; name: string; email: string; created_at: string | null; token_balance: number; used_tokens: number;
  /** null until a balance is entered. */
  covered: boolean | null;
}
export const fetchOpenAIPool = () => get<OpenAIPool>("/openai-tokens");
export const fetchOpenAIPoolUsers = (params: { search?: string; only_short?: boolean; page?: number; limit?: number }) =>
  get<{ total: number; page: number; limit: number; users: OpenAIPoolUser[] }>("/openai-tokens/users",
    { ...params, only_short: params.only_short ? "true" : "" } as Record<string, string | number>);
export const saveOpenAIBalance = (balanceUsd: number, note: string) =>
  send<OpenAIPool>("POST", "/openai-tokens/balance", { balance_usd: balanceUsd, note });

/** Spending and tokens as the OpenAI platform itself reports them (needs OPENAI_ADMIN_KEY on the server). */
export interface OpenAILive {
  connected: boolean;
  /** no_key: OPENAI_ADMIN_KEY not set; rejected: OpenAI refused the key; unavailable: OpenAI did not answer. */
  error: "no_key" | "rejected" | "unavailable" | null;
  fetched_at?: string; days?: number;
  today_usd?: number; month_usd?: number; period_usd?: number; period_tokens?: number; period_requests?: number;
  daily?: { date: string; usd: number; input_tokens: number; output_tokens: number; requests: number }[];
  by_model?: { model: string; input_tokens: number; output_tokens: number; requests: number }[];
  by_line_item?: { line_item: string; usd: number }[];
}
export const fetchOpenAILive = (refresh = false) =>
  get<OpenAILive>("/openai-tokens/live", (refresh ? { refresh: "true" } : {}) as Record<string, string | number>);

/** Whether OpenAI's admin key is set: only a hint like "sk-admin-…abcd" ever comes back, never the key. */
export interface OpenAIAdminKey {
  set: boolean; source: "page" | "env" | null; hint: string; updated_by: string; updated_at: string | null;
}
export const fetchOpenAIAdminKey = () => get<OpenAIAdminKey>("/openai-tokens/admin-key");
/** OpenAI checks the key first; a key it refuses is not saved. */
export const saveOpenAIAdminKey = (key: string) => send<OpenAIAdminKey>("PUT", "/openai-tokens/admin-key", { key });
export const removeOpenAIAdminKey = () => send<OpenAIAdminKey>("DELETE", "/openai-tokens/admin-key", {});
