import { useState } from "react";
import {
  approvePartnerRequest, fetchPartnerRequests, fetchPartners, rejectPartnerRequest, resetPartnerPassword, setPartnerActive,
  type IssuedLogin, type PartnerRequestRow,
} from "../../lib/hiringApi";
import { formatDate } from "./adminFormat";
import { useLoad } from "./useLoad";

type Tab = "pending" | "approved" | "rejected" | "" | "partners";
const TYPES: Record<string, string> = { full_time: "Full-time", internship: "Internship", contract: "Contract", part_time: "Part-time" };
const STATUS_BADGE: Record<string, string> = { pending: "badge-pending", approved: "badge-active", rejected: "badge-rejected" };

/** Hiring partners: companies' collaboration requests from /hire, and the partner
 * logins made by approving them. Approving (or resetting a password) shows the
 * login once, so it can be handed over; it is also emailed to the company. */
export default function HiringPartnersPanel() {
  const [tab, setTab] = useState<Tab>("pending");
  const [issued, setIssued] = useState<(IssuedLogin & { company: string }) | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const requests = useLoad(() => fetchPartnerRequests(tab === "partners" ? "pending" : tab), [tab]);
  const partners = useLoad(() => fetchPartners(), [tab]);

  async function approve(row: PartnerRequestRow) {
    const username = window.prompt(
      `Approve ${row.company_name}?\n\nA login is created and emailed to ${row.email}. ` +
      "Type a username, or leave it empty to make one from the company name:", "");
    if (username === null) return;
    setError("");
    try {
      const result = await approvePartnerRequest(row.id, username.trim());
      setIssued({ ...result, company: row.company_name });
      requests.reload();
      partners.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function reject(row: PartnerRequestRow) {
    const note = window.prompt(`Reject ${row.company_name}'s request? Add a note for the team (optional):`, "");
    if (note === null) return;
    setError("");
    try {
      await rejectPartnerRequest(row.id, note);
      setNotice(`${row.company_name}'s request was rejected.`);
      requests.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function reset(id: string, company: string) {
    if (!window.confirm(`Make a new password for ${company}? Their current password stops working at once.`)) return;
    setError("");
    try {
      setIssued({ ...(await resetPartnerPassword(id)), company });
      partners.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggle(id: string, company: string, active: boolean) {
    if (!active && !window.confirm(`Pause ${company}? They are signed out and cannot log in until you reactivate them.`)) return;
    setError("");
    try {
      await setPartnerActive(id, active);
      setNotice(active ? `${company} can log in again.` : `${company} is paused.`);
      partners.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const counts = requests.data?.counts;
  return (
    <div className="admin-section">
      <div className="admin-panel-tabs">
        {(["pending", "approved", "rejected", ""] as Tab[]).map((key) => (
          <button key={key || "all"} className={`admin-tab${tab === key ? " active" : ""}`} onClick={() => { setTab(key); setNotice(""); }}>
            {key ? key[0].toUpperCase() + key.slice(1) : "All requests"}
            {key && counts ? ` (${counts[key as "pending" | "approved" | "rejected"]})` : ""}
          </button>
        ))}
        <button className={`admin-tab${tab === "partners" ? " active" : ""}`} onClick={() => { setTab("partners"); setNotice(""); }}>
          Partner logins{partners.data ? ` (${partners.data.partners.length})` : ""}
        </button>
      </div>

      <p className="admin-error-text" style={{ color: "var(--text-dim)" }}>
        Companies ask from the <a href="/hire" target="_blank" rel="noreferrer">/hire</a> page. They see learners at the job readiness bar (75 by default) or above, never their contact details; interview requests come to the team by email.
      </p>

      {issued && (
        <div className="admin-success" role="status">
          <b>Login for {issued.company}</b> — share it now; the password is not shown again.<br />
          Username: <code>{issued.username}</code> · Password: <code>{issued.password}</code>{" "}
          <button className="btn btn-outline btn-sm" onClick={() => void navigator.clipboard?.writeText(`Portal: ${window.location.origin}/hire\nUsername: ${issued.username}\nPassword: ${issued.password}`)}>Copy</button>{" "}
          <button className="btn btn-outline btn-sm" onClick={() => setIssued(null)}>Done</button>
          <br /><small>{issued.emailed ? "Also emailed to the company." : "Not emailed (check SMTP settings) — please send it yourself."}</small>
        </div>
      )}
      {notice && <div className="admin-success">{notice}</div>}
      {(error || (tab === "partners" ? partners.error : requests.error)) && (
        <div className="admin-error">{error || (tab === "partners" ? partners.error : requests.error)}</div>
      )}

      {tab !== "partners" ? (
        <div className="admin-table-card">
          <table className="admin-table">
            <thead><tr><th>Company</th><th>Contact</th><th>Hiring for</th><th>Received</th><th>Status</th><th /></tr></thead>
            <tbody>
              {requests.data?.requests.map((r) => (
                <tr key={r.id}>
                  <td className="admin-table-primary">
                    {r.company_name}<br />
                    <small>{[r.industry, r.company_size && `${r.company_size} employees`, r.city].filter(Boolean).join(" · ")}</small>
                    {r.website && <><br /><small>{r.website}</small></>}
                  </td>
                  <td>{r.contact_name}{r.designation ? <small> · {r.designation}</small> : null}<br /><small>{r.email}<br />{r.phone}</small></td>
                  <td style={{ maxWidth: 320 }}>
                    {r.roles}
                    <br /><small>
                      {[r.openings ? `${r.openings} openings` : "", r.employment_types.map((t) => TYPES[t] ?? t).join(", "), r.locations].filter(Boolean).join(" · ")}
                    </small>
                    {r.skills.length > 0 && <><br /><small>Skills: {r.skills.join(", ")}</small></>}
                    {r.message && <><br /><small style={{ whiteSpace: "pre-wrap" }}>“{r.message}”</small></>}
                  </td>
                  <td>{formatDate(r.created_at)}{!r.emailed && <><br /><small>Email not sent</small></>}</td>
                  <td>
                    <span className={`admin-badge ${STATUS_BADGE[r.status] ?? ""}`}>{r.status}</span>
                    {r.admin_note && <><br /><small>{r.admin_note}</small></>}
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      {r.status === "pending" && <button className="btn btn-primary btn-sm" onClick={() => void approve(r)}>Approve</button>}
                      {r.status === "pending" && <button className="btn btn-outline btn-sm" onClick={() => void reject(r)}>Reject</button>}
                      {r.status === "rejected" && <button className="btn btn-outline btn-sm" onClick={() => void approve(r)}>Approve</button>}
                      <a className="btn btn-outline btn-sm" href={`mailto:${r.email}?subject=${encodeURIComponent(`SkillDARA hiring partnership: ${r.company_name}`)}`}>Email</a>
                    </div>
                  </td>
                </tr>
              ))}
              {requests.data && !requests.data.requests.length && <tr><td colSpan={6} className="admin-table-empty">No requests here.</td></tr>}
              {requests.loading && !requests.data && <tr><td colSpan={6} className="admin-table-empty">Loading…</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="admin-table-card">
          <table className="admin-table">
            <thead><tr><th>Company</th><th>Username</th><th>Contact</th><th>Activity</th><th>Status</th><th /></tr></thead>
            <tbody>
              {partners.data?.partners.map((p) => (
                <tr key={p.id}>
                  <td className="admin-table-primary">{p.company_name}<br /><small>Since {formatDate(p.created_at)}</small></td>
                  <td><code>{p.username}</code></td>
                  <td>{p.contact_name}<br /><small>{p.email}<br />{p.phone}</small></td>
                  <td>
                    <small>Last login: {p.last_login_at ? formatDate(p.last_login_at) : "never"}<br />
                      {p.shortlisted} shortlisted · {p.interview_requests} interview requests</small>
                  </td>
                  <td><span className={`admin-badge ${p.status === "active" ? "badge-active" : "badge-rejected"}`}>{p.status === "active" ? "Active" : "Paused"}</span></td>
                  <td>
                    <div className="admin-row-actions">
                      <button className="btn btn-outline btn-sm" onClick={() => void reset(p.id, p.company_name)}>New password</button>
                      <button className="btn btn-outline btn-sm" onClick={() => void toggle(p.id, p.company_name, p.status !== "active")}>
                        {p.status === "active" ? "Pause" : "Reactivate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {partners.data && !partners.data.partners.length && <tr><td colSpan={6} className="admin-table-empty">No partner logins yet. Approve a request to make one.</td></tr>}
              {partners.loading && !partners.data && <tr><td colSpan={6} className="admin-table-empty">Loading…</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
