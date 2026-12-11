import { useState } from "react";
import { deleteUser, fetchConversation, grantUserCoins, setUserPlan, fetchUserDetail, fetchUsers } from "../../lib/adminApi";
import { agentLabel, formatDate, formatMoney, formatNumber, PAYMENT_BADGE } from "./adminFormat";
import { formatPoints } from "../../lib/points";
import { useLoad } from "./useLoad";

/** Names the usage log uses that are not chat agents. */
const USAGE_NAMES: Record<string, string> = {
  boss: "Boss (general chat)", voice: "Voice replies", career_coach: "Career plan", knowledge_test: "Knowledge test", org_assistant: "Organization assistant",
};
function usageLabel(name: string): string {
  if (!name) return "—";
  return USAGE_NAMES[name] ?? agentLabel(name.replace(/_agent$/, "").replace(/_/g, "-"));
}

const PAGE = 25;

function Conversation({ userId, conversationId, onClose }: { userId: string; conversationId: string; onClose: () => void }) {
  const { data, error, loading } = useLoad(() => fetchConversation(userId, conversationId), [userId, conversationId]);
  return (
    <div className="admin-conversation">
      <div className="admin-toolbar">
        <strong>{data ? `${agentLabel(data.agent_id)} · ${data.title}` : "Conversation"}</strong>
        <button className="btn btn-outline btn-sm" onClick={onClose}>Close</button>
      </div>
      {loading && <p className="admin-loading">Loading messages…</p>}
      {error && <div className="admin-error">{error}</div>}
      {data?.messages.map((message, index) => (
        <div className={`admin-message ${message.role === "user" ? "from-user" : "from-agent"}`} key={index}>
          <small>{message.role === "user" ? "User" : "Agent"} · {message.time}</small>
          <p>{message.content}</p>
        </div>
      ))}
      {data && !data.messages.length && <p className="admin-loading">No messages saved in this conversation.</p>}
    </div>
  );
}

function UserDetail({ userId, onBack, onDeleted }: { userId: string; onBack: () => void; onDeleted: (email: string) => void }) {
  const { data, error, loading, reload } = useLoad(() => fetchUserDetail(userId), [userId]);
  const [open, setOpen] = useState<string | null>(null);
  const [granting, setGranting] = useState(false);
  const [grantNote, setGrantNote] = useState("");
  const [planChoice, setPlanChoice] = useState("");
  const [planCoins, setPlanCoins] = useState(true);
  const [savingPlan, setSavingPlan] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function remove(name: string, email: string) {
    const typed = window.prompt(
      `Delete ${name}'s account?\n\nThis permanently erases their chats, progress and data in every agent, and they can no longer sign in. ` +
      "Their payment records are kept (tax law). This cannot be undone.\n\nType their email to confirm:",
    );
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== email.toLowerCase()) {
      setDeleteError("The email didn't match, so nothing was deleted.");
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteUser(userId, typed.trim());
      onDeleted(email);
    } catch (err) {
      setDeleteError((err as Error).message);
      setDeleting(false);
    }
  }
  async function addCoins(name: string) {
    const typed = window.prompt(`How many coins do you want to give ${name}? (1 to 100000)\n\nThey are free for the user and show in their billing history as "Coins from SkillDARA".`);
    if (typed === null) return;
    const coins = Number(typed.trim());
    if (!Number.isInteger(coins) || coins < 1 || coins > 100000) {
      setGrantNote("");
      setDeleteError("Enter a whole number of coins from 1 to 100000.");
      return;
    }
    setGranting(true);
    setDeleteError("");
    setGrantNote("");
    try {
      await grantUserCoins(userId, coins);
      setGrantNote(`${formatPoints(coins)} coins added to ${name}.`);
      reload();
    } catch (err) {
      setDeleteError((err as Error).message);
    } finally {
      setGranting(false);
    }
  }
  async function changePlan(name: string, choice: string, label: string) {
    if (!choice) return;
    if (!window.confirm(choice === "free" ? `Move ${name} to the Free plan?` : `Put ${name} on the ${label} plan${planCoins ? " and add its coins" : ""}? It is free for them.`)) return;
    setSavingPlan(true);
    setDeleteError("");
    setGrantNote("");
    try {
      const result = await setUserPlan(userId, choice, planCoins);
      setGrantNote(`${name} is now on the ${result.plan_name} plan${result.coins ? ` (+${formatPoints(result.coins)} coins)` : ""}.`);
      setPlanChoice("");
      reload();
    } catch (err) {
      setDeleteError((err as Error).message);
    } finally {
      setSavingPlan(false);
    }
  }
  if (loading && !data) return <p className="admin-loading">Loading this user…</p>;
  if (error) return <div className="admin-section"><button className="btn btn-outline btn-sm admin-back-btn" onClick={onBack}>← All users</button><div className="admin-error">{error}</div></div>;
  if (!data) return null;
  const { user, totals } = data;
  return (
    <div className="admin-section">
      <button className="btn btn-outline btn-sm admin-back-btn" onClick={onBack}>← All users</button>
      <div className="admin-user-head">
        <div>
          <h3>{user.name}{user.is_admin && <span className="admin-badge badge-pending">admin</span>}</h3>
          <p>{user.email}{user.mobile ? ` · ${user.mobile}` : ""} · {user.google ? "Google sign-in" : "Email and password"}</p>
          <small>Joined {formatDate(user.created_at)}{user.consent_accepted_at ? ` · consent ${formatDate(user.consent_accepted_at)} (policy ${user.consent_policy_version ?? "?"})` : ""}</small>
        </div>
        <div className="admin-user-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={granting} onClick={() => void addCoins(user.name)}>
          {granting ? "Adding…" : "+ Add coins"}
        </button>
        {!user.is_admin && (
          <button type="button" className="btn btn-outline btn-sm btn-danger" disabled={deleting} onClick={() => void remove(user.name, user.email)}>
            {deleting ? "Deleting…" : "Delete user"}
          </button>
        )}
        </div>
      </div>
      {deleteError && <div className="admin-error" role="alert">{deleteError}</div>}
      {grantNote && <div className="admin-success" role="status">{grantNote}</div>}
      <div className="admin-plan-row">
        <span>Plan: <strong>{user.plan_name || "Free"}</strong>{user.plan_expires_at && user.plan !== "lifetime" ? ` · until ${formatDate(user.plan_expires_at)}` : ""}</span>
        <select aria-label="Change plan" value={planChoice} disabled={savingPlan} onChange={(event) => setPlanChoice(event.target.value)}>
          <option value="">Change plan…</option>
          {(data.plans || []).map((plan) => <option key={plan.id} value={plan.id}>{plan.name} ({formatPoints(plan.points)} coins)</option>)}
          <option value="free">Free (end the current plan)</option>
        </select>
        {planChoice && planChoice !== "free" && (
          <label><input type="checkbox" checked={planCoins} onChange={(event) => setPlanCoins(event.target.checked)} /> Also add the plan's coins</label>
        )}
        <button type="button" className="btn btn-primary btn-sm" disabled={!planChoice || savingPlan}
          onClick={() => void changePlan(user.name, planChoice, (data.plans || []).find((plan) => plan.id === planChoice)?.name || planChoice)}>
          {savingPlan ? "Saving…" : "Save plan"}
        </button>
      </div>
      <div className="admin-kpis">
        <div className="admin-kpi"><span>Paid so far</span><strong>{formatMoney(totals.paid)}</strong><small>{totals.paid_payments} of {totals.payments} payments paid</small></div>
        <div className="admin-kpi"><span>Coins balance</span><strong>{formatPoints(user.points)}</strong><small>{formatPoints(totals.points_bought)} bought</small></div>
        <div className="admin-kpi"><span>Chats</span><strong>{formatNumber(totals.conversations)}</strong><small>{formatNumber(totals.messages)} messages</small></div>
      </div>

      <h4>Payments</h4>
      <div className="admin-table-card">
        <table className="admin-table">
          <thead><tr><th>For</th><th>Amount</th><th>Coins</th><th>Status</th><th>Created</th><th>Paid</th><th>Razorpay</th></tr></thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id}>
                <td className="admin-table-primary">{p.label}</td><td>{formatMoney(p.amount)}</td><td>{p.points ? formatPoints(p.points) : "—"}</td>
                <td><span className={`admin-badge ${PAYMENT_BADGE[p.status] || "badge-expired"}`}>{p.status}</span></td>
                <td>{formatDate(p.created_at)}</td><td>{formatDate(p.paid_at)}</td><td><small>{p.razorpay_payment_id || "—"}</small></td>
              </tr>
            ))}
            {!data.payments.length && <tr><td colSpan={7} className="admin-table-empty">No payments.</td></tr>}
          </tbody>
        </table>
      </div>

      <h4>Chats with agents</h4>
      <div className="admin-table-card">
        <table className="admin-table">
          <thead><tr><th>Agent</th><th>Title</th><th>Messages</th><th>Last activity</th><th /></tr></thead>
          <tbody>
            {data.conversations.map((c) => (
              <tr key={c.id}>
                <td className="admin-table-primary">{agentLabel(c.agent_id)}</td>
                <td>{c.title}{c.deleted && <span className="admin-badge badge-expired">deleted by user</span>}</td>
                <td>{c.messages}</td><td>{formatDate(c.updated_at)}</td>
                <td><button className="btn btn-outline btn-sm" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "Hide" : "Read"}</button></td>
              </tr>
            ))}
            {!data.conversations.length && <tr><td colSpan={5} className="admin-table-empty">No chats yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <Conversation userId={userId} conversationId={open} onClose={() => setOpen(null)} />}

      <h4>Coins used</h4>
      <p className="admin-loading">Every charge against this account's balance. Some use leaves no chat: Boss, voice replies, the career plan and knowledge tests.</p>
      {!!data.usage_by_agent?.length && (
        <div className="admin-table-card">
          <table className="admin-table">
            <thead><tr><th>Where</th><th>Times</th><th>Coins</th></tr></thead>
            <tbody>
              {data.usage_by_agent.map((row) => (
                <tr key={row.agent_name || "none"}><td className="admin-table-primary">{usageLabel(row.agent_name)}</td><td>{formatNumber(row.uses)}</td><td>{formatPoints(row.points)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="admin-table-card">
        <table className="admin-table">
          <thead><tr><th>When</th><th>Where</th><th>Action</th><th>Coins</th></tr></thead>
          <tbody>
            {data.usage?.map((row, index) => (
              <tr key={`${row.created_at}-${index}`}>
                <td>{formatDate(row.created_at)}</td><td className="admin-table-primary">{usageLabel(row.agent_name)}</td>
                <td>{row.action ? row.action.replace(/_/g, " ") : "—"}</td><td>{formatPoints(row.points)}</td>
              </tr>
            ))}
            {!data.usage?.length && <tr><td colSpan={4} className="admin-table-empty">No coins used yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <h4>Where they are in each agent</h4>
      <div className="admin-table-card">
        <table className="admin-table">
          <thead><tr><th>Agent</th><th>Current step</th><th>Updated</th></tr></thead>
          <tbody>
            {data.agent_progress.map((p) => (
              <tr key={`${p.agent_id}:${p.chat_id}`}><td className="admin-table-primary">{p.agent_id}</td><td>{p.step ? p.step.replace(/_/g, " ") : "—"}</td><td>{formatDate(p.updated_at)}</td></tr>
            ))}
            {!data.agent_progress.length && <tr><td colSpan={3} className="admin-table-empty">No saved agent progress.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function UsersPanel() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const { data, error, loading, reload } = useLoad(() => fetchUsers({ search: query, sort, page, limit: PAGE }), [query, sort, page]);

  if (selected) {
    return <UserDetail userId={selected} onBack={() => setSelected(null)}
      onDeleted={(email) => { setSelected(null); setNotice(`${email} was deleted.`); reload(); }} />;
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  return (
    <div className="admin-section">
      <form className="admin-toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <input className="admin-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, email or mobile" aria-label="Search users" />
        <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} aria-label="Sort users">
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="spent">Most paid</option>
          <option value="active">Recently active</option><option value="balance">Lowest coins</option>
        </select>
        <button className="btn btn-outline btn-sm" type="submit">Search</button>
      </form>
      {notice && <div className="admin-loading" role="status">{notice}</div>}
      {error && <div className="admin-error">{error} <button className="btn btn-outline btn-sm" onClick={reload}>Retry</button></div>}
      <div className="admin-table-card">
        <table className="admin-table">
          <thead><tr><th>User</th><th>Joined</th><th>Coins</th><th>Paid</th><th>Chats</th><th>Agents used</th><th>Last active</th></tr></thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.id} className="admin-row-click" onClick={() => setSelected(u.id)} tabIndex={0}
                onKeyDown={(event) => { if (event.key === "Enter") setSelected(u.id); }}>
                <td className="admin-table-primary">{u.name}{u.is_admin && <span className="admin-badge badge-pending">admin</span>}<br /><small>{u.email}</small></td>
                <td>{formatDate(u.created_at)}</td><td>{formatPoints(u.points)}</td><td>{formatMoney(u.paid_total)}</td>
                <td>{u.chats}</td><td>{u.agents_used}</td><td>{formatDate(u.last_active)}</td>
              </tr>
            ))}
            {data && !data.users.length && <tr><td colSpan={7} className="admin-table-empty">No users match.</td></tr>}
            {loading && !data && <tr><td colSpan={7} className="admin-table-empty">Loading…</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="admin-toolbar">
        <button className="btn btn-outline btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>← Previous</button>
        <small className="admin-loading">Page {page} of {pages} · {data ? formatNumber(data.total) : 0} users · click a user for their full history</small>
        <button className="btn btn-outline btn-sm" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>Next →</button>
      </div>
    </div>
  );
}
