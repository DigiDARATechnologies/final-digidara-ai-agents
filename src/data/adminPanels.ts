/** Registry of admin panels shown in AdminShell's sidebar — one entry per
 * agent that exposes admin actions. Adding a future agent's admin panel is
 * one more entry here plus a `case` in AdminShell's render switch; no other
 * agent's files change (mirrors data/agents.ts's extensibility for the
 * student-facing chat cards). */
export interface AdminPanelMeta {
  id: string;
  label: string;
  icon: string;
  desc: string;
}

export const ADMIN_PANELS: AdminPanelMeta[] = [
  { id: "dashboard", label: "Dashboard", icon: "📊", desc: "Revenue, users, points and agent activity at a glance." },
  { id: "organizations", label: "Organizations", icon: "🏫", desc: "Create colleges and companies with their admin logins, and open any organization's dashboard." },
  { id: "users", label: "Users", icon: "👥", desc: "Every account, and each user's payments, chats and progress from end to end." },
  { id: "openai-tokens", label: "OpenAI tokens", icon: "🪙", desc: "The OpenAI account's credit left, the tokens given to every user, and whether it covers them all." },
  { id: "payments", label: "Payments", icon: "💳", desc: "Every payment: what was bought, how much was credited, and its status." },
  { id: "boss-reports", label: "Boss reports", icon: "🛟", desc: "Problems learners asked Boss to report, with the ones that keep coming back first." },
  { id: "hiring-partners", label: "Hiring partners", icon: "🤝", desc: "Companies asking to hire job-ready students: approve them to issue their portal login, and manage partner accounts." },
  { id: "enterprise", label: "Enterprise", icon: "🏢", desc: "Organizations that asked about the Enterprise plan from the billing page." },
  { id: "courses", label: "Courses", icon: "🎬", desc: "Courses for every learner: lessons with videos and handbooks or notes." },
  { id: "agents", label: "Agents", icon: "🤖", desc: "Every registered agent: health, actions, endpoint and how much it is used." },
  {
    id: "job-agent",
    label: "Job Agent",
    icon: "🔎",
    desc: "Job moderation queue, scraper source health, Greenhouse/Apify collection, and user plan tiers.",
  },
];
