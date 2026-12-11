/** /ai-dashboard — admin dashboard for the Job Readiness checkup. Platform admins only:
 * the page asks for an admin sign-in, and the server checks it on every call. Shows the
 * overview, every submission with everything the student filled in, CSV export and PDFs. */
import { useCallback, useEffect, useState } from "react";
import { fetchMe, login, normalizeAuthError } from "../../lib/authApi";
import {
  adminDelete, adminDetail, adminDownload, adminExportPath, adminList, adminPdfPath, adminStats, adminUpdate, adminZipPath,
  type Detail, type Filters, type RowList, type Stats,
} from "../../lib/careerCheckupApi";
import { sessionToken, setSessionToken } from "../../lib/session";
import { ReportView } from "./CareerCheckupPage";
import navLogo from "../../assets/skilldara-logo.png";
import "./CareerCheckup.css";

type Tab = "overview" | "students" | "leads";
const BANDS = [["not_ready", "Not ready yet"], ["developing", "Developing"], ["almost_ready", "Almost ready"], ["job_ready", "Job ready"]];
const YEARS = ["1st year", "2nd year", "3rd year", "Final year", "Graduated", "Working professional"];
const STATUSES = [["new", "New"], ["contacted", "Contacted"], ["joined", "Joined"], ["not_interested", "Not interested"]];
const BAND_COLOR: Record<string, string> = { not_ready: "#dc2626", developing: "#f59e0b", almost_ready: "#2563eb", job_ready: "#16a34a" };
const fmt = (iso: string | null) => (iso ? new Date(iso + (iso.endsWith("Z") ? "" : "Z")).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

export default function AiDashboard() {
  const [state, setState] = useState<"checking" | "login" | "denied" | "ok">("checking");
  const [adminName, setAdminName] = useState("");

  const check = useCallback(async () => {
    const token = sessionToken();
    if (!token) return setState("login");
    try {
      const me = await fetchMe(token);
      setAdminName(me.name);
      setState(me.is_admin ? "ok" : "denied");
    } catch {
      setState("login");
    }
  }, []);

  useEffect(() => {
    document.title = "AI Dashboard · Job Readiness | SkillDARA";
    void Promise.resolve().then(check);
  }, [check]);

  if (state === "checking") return <div className="ad-page ad-center">Loading…</div>;
  if (state === "login" || state === "denied") return <AdminLogin denied={state === "denied"} onDone={check} />;
  return <Dashboard adminName={adminName} onSignOut={() => { setSessionToken(null); setState("login"); }} />;
}

function AdminLogin({ denied, onDone }: { denied: boolean; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(denied ? "This account is not an admin. Sign in with an admin account." : "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="ad-page ad-center">
      <form className="cc-card ad-login" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError("");
        try {
          const res = await login(email.trim(), password);
          setSessionToken(res.access_token);
          onDone();
        } catch (err) {
          setError(normalizeAuthError(err));
        } finally { setBusy(false); }
      }}>
        <img src={navLogo} alt="SkillDARA" className="ad-login-logo" />
        <h2>AI Dashboard</h2>
        <p className="cc-muted">Job Readiness checkup · Admin sign-in</p>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="cc-error">{error}</p>}
        <button className="cc-btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}

function Dashboard({ adminName, onSignOut }: { adminName: string; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [filters, setFilters] = useState<Filters>({});
  const [stats, setStats] = useState<Stats | null>(null);
  const [list, setList] = useState<RowList | null>(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const effective: Filters = { ...filters, leads: tab === "leads" || undefined };
  const query = JSON.stringify(effective);
  const [reload, setReload] = useState(0);
  const load = useCallback(() => setReload((n) => n + 1), []);

  useEffect(() => {
    const f = JSON.parse(query) as Filters;
    adminStats(f).then((s) => { setStats(s); setError(""); }).catch((e: Error) => setError(e.message));
    adminList(f, page).then(setList).catch((e: Error) => setError(e.message));
  }, [query, page, reload]);

  const setF = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setPage(1);
    setFilters((f) => ({ ...f, [k]: e.target.value }));
  };

  async function download(path: string, name: string, label: string) {
    setBusy(label);
    try { await adminDownload(path, name); } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }

  const pages = list ? Math.max(1, Math.ceil(list.total / list.limit)) : 1;

  return (
    <div className="ad-page">
      <header className="ad-top">
        <div className="ad-top-left">
          <img src={navLogo} alt="SkillDARA" />
          <div><b>AI Dashboard</b><span>Job Readiness checkup</span></div>
        </div>
        <div className="ad-top-right">
          <a href="/check-your-job-readiness" target="_blank" rel="noreferrer">Open checkup ↗</a>
          <span className="cc-muted">{adminName}</span>
          <button className="cc-btn-ghost" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <nav className="ad-tabs">
        {([["overview", "Overview"], ["students", "All students"], ["leads", "Leads"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={tab === k ? "is-on" : ""} onClick={() => { setTab(k); setPage(1); }}>{l}</button>
        ))}
      </nav>

      <div className="ad-filters">
        <input placeholder="Search name, mobile, email, ref" value={filters.q || ""} onChange={setF("q")} />
        <select value={filters.college || ""} onChange={setF("college")}>
          <option value="">All colleges</option>
          {list?.filters.colleges.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={filters.year || ""} onChange={setF("year")}>
          <option value="">All years</option>
          {YEARS.map((y) => <option key={y}>{y}</option>)}
        </select>
        <select value={filters.band || ""} onChange={setF("band")}>
          <option value="">All bands</option>
          {BANDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={filters.source || ""} onChange={setF("source")}>
          <option value="">All sources</option>
          {list?.filters.sources.map((s) => <option key={s}>{s}</option>)}
        </select>
        {tab === "leads" && (
          <select value={filters.lead_status || ""} onChange={setF("lead_status")}>
            <option value="">All statuses</option>
            {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        )}
        <input type="number" min={0} max={100} placeholder="Min score" value={filters.min_score || ""} onChange={setF("min_score")} />
        <input type="number" min={0} max={100} placeholder="Max score" value={filters.max_score || ""} onChange={setF("max_score")} />
        <input type="date" value={filters.date_from || ""} onChange={setF("date_from")} title="From" />
        <input type="date" value={filters.date_to || ""} onChange={setF("date_to")} title="To" />
        <button className="cc-btn-ghost" onClick={() => { setFilters({}); setPage(1); }}>Clear</button>
        <span className="ad-spacer" />
        <button className="cc-btn cc-btn-sm" disabled={!!busy} onClick={() => download(adminExportPath(effective), "job_readiness.csv", "csv")}>
          {busy === "csv" ? "Exporting…" : "⬇ Excel / CSV"}
        </button>
        <button className="cc-btn cc-btn-sm" disabled={!!busy} onClick={() => download(adminZipPath(effective), "job_readiness_pdfs.zip", "zip")}>
          {busy === "zip" ? "Building…" : "⬇ All PDFs (ZIP)"}
        </button>
      </div>

      {error && <p className="cc-error ad-pad">{error}</p>}

      {tab === "overview" && stats && <Overview stats={stats} />}

      {(tab !== "overview" || (stats && stats.completed > 0)) && list && (
        <div className="ad-table-wrap">
          {tab === "overview" && <h3 className="ad-pad">Latest submissions</h3>}
          <table className="ad-table">
            <thead><tr>
              <th>Date</th><th>Name</th><th>Mobile</th><th>College</th><th>Year</th><th>Target role</th><th>Score</th><th>Band</th>
              {tab === "leads" ? <th>Status</th> : <th>Contact OK</th>}<th />
            </tr></thead>
            <tbody>
              {list.rows.length === 0 && <tr><td colSpan={10} className="ad-empty">No submissions yet. Share skilldara.com/check-your-job-readiness to get started.</td></tr>}
              {list.rows.map((r) => (
                <tr key={r.ref} onClick={() => setOpen(r.ref)}>
                  <td>{fmt(r.created_at)}</td>
                  <td><b>{r.name}</b><br /><span className="cc-muted">{r.email}</span></td>
                  <td>{r.mobile}</td><td>{r.college}</td><td>{r.year}</td><td>{r.target_role}</td>
                  <td><b>{r.total}</b>/100</td>
                  <td><span className="cc-band cc-band-sm" style={{ background: BAND_COLOR[r.band] }}>{r.band_label}</span></td>
                  <td>{tab === "leads" ? STATUSES.find(([k]) => k === r.lead_status)?.[1] : r.contact_consent ? "✅" : "—"}</td>
                  <td>
                    <button className="cc-btn-ghost ad-mini" onClick={(e) => { e.stopPropagation(); download(adminPdfPath(r.ref), `${r.ref}.pdf`, r.ref); }}>
                      {busy === r.ref ? "…" : "PDF"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {tab !== "overview" && (
            <div className="ad-pager">
              <span className="cc-muted">{list.total} total</span>
              <button className="cc-btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
              <span>Page {page} of {pages}</span>
              <button className="cc-btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next →</button>
            </div>
          )}
        </div>
      )}

      {open && <DetailDrawer refId={open} onClose={() => setOpen(null)} onChanged={load} onDownload={download} busy={busy} />}
    </div>
  );
}

function Overview({ stats }: { stats: Stats }) {
  const maxDaily = Math.max(1, ...stats.daily.map((d) => d.count));
  const maxBand = Math.max(1, ...stats.bands.map((b) => b.count));
  return (
    <div className="ad-overview">
      <div className="ad-kpis">
        <div className="ad-kpi"><span>Completed</span><b>{stats.completed}</b></div>
        <div className="ad-kpi"><span>Average score</span><b>{stats.avg_score}<small>/100</small></b></div>
        <div className="ad-kpi"><span>Leads (contact OK)</span><b>{stats.leads}</b></div>
        <div className="ad-kpi"><span>Weakest area</span><b className="ad-kpi-text">{stats.weakest_area || "—"}</b></div>
      </div>
      <div className="ad-panels">
        <div className="cc-card">
          <h3>Students by band</h3>
          {stats.bands.map((b) => (
            <div key={b.key} className="cc-bar-row">
              <span>{b.label}</span>
              <div className="cc-bar"><div style={{ width: `${(b.count / maxBand) * 100}%`, background: BAND_COLOR[b.key] }} /></div>
              <b>{b.count}</b>
            </div>
          ))}
        </div>
        <div className="cc-card">
          <h3>Average score by area (out of 20)</h3>
          {stats.areas.map((a) => (
            <div key={a.key} className="cc-bar-row">
              <span>{a.label}</span>
              <div className="cc-bar"><div style={{ width: `${a.avg * 5}%`, background: "#17348e" }} /></div>
              <b>{a.avg}</b>
            </div>
          ))}
        </div>
        <div className="cc-card">
          <h3>Completions per day</h3>
          {stats.daily.length === 0 ? <p className="cc-muted">No data yet.</p> : (
            <div className="ad-daily">
              {stats.daily.map((d) => (
                <div key={d.date} title={`${d.date}: ${d.count}`}>
                  <div style={{ height: `${(d.count / maxDaily) * 100}%` }} />
                  <span>{d.date.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="cc-card">
          <h3>Top colleges</h3>
          {stats.top_colleges.length === 0 ? <p className="cc-muted">No data yet.</p> : (
            <table className="ad-mini-table"><tbody>
              {stats.top_colleges.map((c) => <tr key={c.college}><td>{c.college}</td><td><b>{c.count}</b></td></tr>)}
            </tbody></table>
          )}
          <h3>Biggest worries</h3>
          {stats.worries.map((w) => <div key={w.label} className="ad-worry"><span>{w.label}</span><b>{w.count}</b></div>)}
        </div>
      </div>
    </div>
  );
}

function DetailDrawer({ refId, onClose, onChanged, onDownload, busy }: {
  refId: string; onClose: () => void; onChanged: () => void;
  onDownload: (path: string, name: string, label: string) => Promise<void>; busy: string;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    adminDetail(refId).then((x) => { setD(x); setNote(x.admin_note); }).catch((e: Error) => setError(e.message));
  }, [refId]);

  async function update(body: { lead_status?: string; admin_note?: string }) {
    try {
      const x = await adminUpdate(refId, body);
      setD(x); setSaved("Saved"); onChanged();
      setTimeout(() => setSaved(""), 1500);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="ad-drawer-bg" onClick={onClose}>
      <aside className="ad-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ad-drawer-head">
          <div><b>{d?.name || refId}</b><span className="cc-muted"> · {refId}</span></div>
          <button className="cc-btn-ghost" onClick={onClose}>✕</button>
        </div>
        {error && <p className="cc-error">{error}</p>}
        {!d ? <p className="cc-muted">Loading…</p> : (
          <div className="ad-drawer-body">
            <div className="ad-actions">
              <button className="cc-btn cc-btn-sm" onClick={() => onDownload(adminPdfPath(d.ref, true), `${d.ref}_full.pdf`, "full")}>
                {busy === "full" ? "…" : "⬇ Full PDF (with all answers)"}
              </button>
              <button className="cc-btn-ghost" onClick={() => onDownload(adminPdfPath(d.ref, false), `${d.ref}.pdf`, "student")}>
                {busy === "student" ? "…" : "⬇ Student PDF"}
              </button>
              <button className="cc-btn-ghost ad-danger" onClick={async () => {
                if (!window.confirm(`Delete ${d.name}'s checkup? This cannot be undone.`)) return;
                try { await adminDelete(d.ref); onChanged(); onClose(); } catch (e) { setError((e as Error).message); }
              }}>Delete</button>
            </div>

            <h3>Student details</h3>
            <dl className="ad-dl">
              {[
                ["Name", d.name], ["Mobile", d.mobile], ["Email", d.email], ["City", d.city || "—"],
                ["College", d.college], ["Degree & branch", d.degree], ["Year", d.year], ["Target role", d.target_role],
                ["Biggest worry", d.worry || "—"], ["Source link", d.source || "—"], ["Submitted", fmt(d.created_at)],
                ["18 or older", d.age_confirmed ? "Yes" : "No"],
                ["Contact consent", d.contact_consent ? `Yes – ${d.consent_channels.join(", ")}` : "No"],
                ["Report written by", d.ai_generated ? "AI (personalised)" : "Ready-written tips"],
              ].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>

            <div className="ad-lead">
              <label>Lead status
                <select value={d.lead_status} onChange={(e) => update({ lead_status: e.target.value })}>
                  {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label>Admin note
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} />
              </label>
              <button className="cc-btn-ghost" onClick={() => update({ admin_note: note })}>Save note</button>
              {saved && <span className="ad-saved">{saved}</span>}
            </div>

            <h3>All answers ({d.questions.reduce((s, q) => s + q.points, 0)}/100 raw points)</h3>
            <table className="ad-answers">
              <thead><tr><th>#</th><th>Area</th><th>Question</th><th>Answer</th><th>Points</th></tr></thead>
              <tbody>{d.questions.map((q) => (
                <tr key={q.id}><td>{q.id}</td><td>{q.area}</td><td>{q.question}</td><td><b>{q.answer}</b></td>
                  <td className={q.points === 10 ? "ad-good" : q.points === 0 ? "ad-bad" : ""}>{q.points}/{q.max}</td></tr>
              ))}</tbody>
            </table>

            {d.proof.length > 0 && (<>
            <h3>Prove it ({d.proof.filter((p) => p.correct).length}/{d.proof.length} correct)</h3>
            <table className="ad-answers">
              <thead><tr><th>#</th><th>Question</th><th>Their answer</th><th>Right answer</th><th /></tr></thead>
              <tbody>{d.proof.map((p) => (
                <tr key={p.id}><td>{p.id}</td><td>{p.question}</td><td>{p.answer}</td><td>{p.correct_answer}</td><td>{p.correct ? "✅" : "❌"}</td></tr>
              ))}</tbody>
            </table>
            </>)}

            <h3>Report the student received</h3>
            <ReportView report={d.report} admin />
          </div>
        )}
      </aside>
    </div>
  );
}
