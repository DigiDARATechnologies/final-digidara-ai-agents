/** The signed-in partner's portal: the talent pool (learners at or above the job
 * readiness bar), its overview, filters and shortlist. A student's full performance
 * opens at /hire?student=<id> so the browser's Back button returns to the list. */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import navLogo from "../../assets/skilldara-logo.png";
import {
  changePartnerPassword, fetchTalent, SessionEnded, setShortlisted,
  type Partner, type TalentCard, type TalentPage, type TalentQuery,
} from "../../lib/hiringApi";
import { BandPill, ColumnChart, RankedBars, ScoreRing } from "./hireCharts";
import { useCountUp } from "./hireUtils";
import HireStudent from "./HireStudent";
import { Avatar } from "./Avatar";
import { initials } from "./hireUtils";

type Tab = "pool" | "shortlist";
const PAGE = 24;

const studentFromUrl = () => new URLSearchParams(window.location.search).get("student");

export default function HireDashboard({ partner, onSignOut }: { partner: Partner; onSignOut: (message?: string) => void }) {
  const [tab, setTab] = useState<Tab>("pool");
  const [data, setData] = useState<TalentPage | null>(null);
  const [students, setStudents] = useState<TalentCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<TalentQuery>({ sort: "score" });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(studentFromUrl);
  const [menu, setMenu] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [toast, setToast] = useState("");
  const scrollY = useRef(0);
  // True when the open profile was pushed onto history by this page, so Back can pop it.
  const pushed = useRef(false);

  const handleError = useCallback((e: unknown) => {
    if (e instanceof SessionEnded) onSignOut(e.message);
    else setError((e as Error).message);
  }, [onSignOut]);

  // Search waits for a pause in typing.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery((q) => (q.q === search.trim() ? q : { ...q, q: search.trim() })), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => { setPage(1); }, [query, tab]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetchTalent({ ...query, shortlisted: tab === "shortlist", page, limit: PAGE })
      .then((result) => {
        if (!active) return;
        setData(result);
        setStudents((current) => (page === 1 ? result.students : [...current, ...result.students.filter((s) => !current.some((c) => c.id === s.id))]));
      })
      .catch((e) => { if (active) handleError(e); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, tab, page, handleError]);

  useEffect(() => {
    const onPop = () => { pushed.current = false; setOpenId(studentFromUrl()); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function open(id: string) {
    scrollY.current = window.scrollY;
    window.history.pushState({}, "", `/hire?student=${encodeURIComponent(id)}`);
    pushed.current = true;
    setOpenId(id);
    window.scrollTo({ top: 0 });
  }

  function close() {
    if (pushed.current && studentFromUrl()) {
      window.history.back();
    } else {
      // Opened from a link: there is no list entry behind it to go back to.
      window.history.replaceState({}, "", "/hire");
      setOpenId(null);
    }
    pushed.current = false;
    window.setTimeout(() => window.scrollTo({ top: scrollY.current }), 0);
  }

  const patchStudent = useCallback((id: string, patch: Partial<TalentCard>) => {
    setStudents((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  async function toggleShortlist(card: TalentCard) {
    const on = !card.shortlisted;
    patchStudent(card.id, { shortlisted: on });
    try {
      await setShortlisted(card.id, on);
      setToast(on ? `${card.name} added to your shortlist` : `${card.name} removed from your shortlist`);
      setData((d) => d && { ...d, stats: { ...d.stats, shortlisted: d.stats.shortlisted + (on ? 1 : -1) } });
      if (!on && tab === "shortlist") setStudents((list) => list.filter((s) => s.id !== card.id));
    } catch (e) {
      patchStudent(card.id, { shortlisted: !on });
      handleError(e);
    }
  }

  const firstName = partner.contact_name.split(/\s+/)[0] || partner.company_name;
  const filtersOn = Boolean(query.q || query.role || query.college || query.skill || query.min_score);

  return (
    <div className="hx-page hx-app">
      <header className="hx-topbar">
        <div className="hx-topbar-inner">
          <a href="/hire" className="hx-topbar-brand" onClick={(e) => { e.preventDefault(); if (openId) close(); setTab("pool"); }}>
            <img src={navLogo} alt="SkillDARA" height={34} />
            <span className="hx-topbar-tag">Hiring Partners</span>
          </a>
          <nav className="hx-tabs" aria-label="Portal">
            <button type="button" className={tab === "pool" && !openId ? "is-on" : ""} onClick={() => { if (openId) close(); setTab("pool"); }}>Talent pool</button>
            <button type="button" className={tab === "shortlist" && !openId ? "is-on" : ""} onClick={() => { if (openId) close(); setTab("shortlist"); }}>
              Shortlist {data && data.stats.shortlisted > 0 && <span className="hx-count">{data.stats.shortlisted}</span>}
            </button>
          </nav>
          <div className="hx-account">
            <button type="button" className="hx-account-btn" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
              <span className="hx-company-mark" aria-hidden="true">{initials(partner.company_name)}</span>
              <span className="hx-account-name"><b>{partner.company_name}</b><small>{partner.username}</small></span>
              <span aria-hidden="true">▾</span>
            </button>
            {menu && (
              <div className="hx-menu" role="menu" onMouseLeave={() => setMenu(false)}>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); setPasswordOpen(true); }}>Change password</button>
                <button type="button" role="menuitem" onClick={() => onSignOut()}>Log out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      {openId ? (
        <HireStudent id={openId} onBack={close} onError={handleError} onToast={setToast}
          onChange={(patch) => {
            patchStudent(openId, patch);
            if (patch.shortlisted !== undefined) setData((d) => d && { ...d, stats: { ...d.stats, shortlisted: d.stats.shortlisted + (patch.shortlisted ? 1 : -1) } });
          }} />
      ) : (
        <main className="hx-app-main">
          {tab === "pool" && (
            <section className="hx-welcome">
              <div>
                <span className="hx-eyebrow hx-eyebrow-light"><span className="hx-eyebrow-dot" />Talent pool · {Math.round(data?.min_readiness ?? 75)}%+ job readiness</span>
                <h1>Welcome, {firstName}</h1>
                <p>Every student here has earned a verified Job Readiness Score of {Math.round(data?.min_readiness ?? 75)} or more across SkillDARA's AI agents. New students join automatically as they cross the bar.</p>
              </div>
              {data && <Kpis page={data} />}
            </section>
          )}

          {tab === "pool" && data && data.stats.total > 0 && (
            <section className="hx-overview">
              <div className="hx-panel">
                <div className="hx-panel-head"><h2>Readiness spread</h2><p>Students by Job Readiness Score</p></div>
                <ColumnChart rows={data.stats.distribution} unit="students" />
              </div>
              <div className="hx-panel">
                <div className="hx-panel-head"><h2>Top target roles</h2><p>What students in the pool are preparing for</p></div>
                <RankedBars rows={data.stats.top_roles} />
              </div>
            </section>
          )}

          {tab === "shortlist" && (
            <section className="hx-section-head">
              <h1>Your shortlist</h1>
              <p>Students you saved. Open a profile to see their full performance, or ask us to arrange an interview.</p>
            </section>
          )}

          <section className="hx-filters" aria-label="Filter students">
            <div className="hx-search">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="m21 21-4.3-4.3M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15z" /></svg>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, role, skill or college" aria-label="Search students" />
            </div>
            <select value={query.role ?? ""} onChange={(e) => setQuery((q) => ({ ...q, role: e.target.value }))} aria-label="Target role">
              <option value="">All roles</option>
              {data?.facets.roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={query.skill ?? ""} onChange={(e) => setQuery((q) => ({ ...q, skill: e.target.value }))} aria-label="Skill">
              <option value="">All skills</option>
              {data?.facets.skills.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={query.college ?? ""} onChange={(e) => setQuery((q) => ({ ...q, college: e.target.value }))} aria-label="College">
              <option value="">All colleges</option>
              {data?.facets.colleges.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={query.min_score ?? ""} onChange={(e) => setQuery((q) => ({ ...q, min_score: e.target.value ? Number(e.target.value) : null }))} aria-label="Minimum score">
              <option value="">Any score</option>
              {[80, 85, 90, 95].map((s) => <option key={s} value={s}>{s}+ readiness</option>)}
            </select>
            <select value={query.sort ?? "score"} onChange={(e) => setQuery((q) => ({ ...q, sort: e.target.value as TalentQuery["sort"] }))} aria-label="Sort">
              <option value="score">Highest score</option>
              <option value="recent">Recently updated</option>
              <option value="name">Name A–Z</option>
            </select>
            {filtersOn && <button type="button" className="hx-clear" onClick={() => { setSearch(""); setQuery({ sort: query.sort }); }}>Clear</button>}
          </section>

          <div className="hx-results-line" aria-live="polite">
            {data && <span><b>{data.total}</b> {data.total === 1 ? "student" : "students"}{filtersOn ? " match your filters" : tab === "shortlist" ? " shortlisted" : " in the pool"}</span>}
          </div>

          {error && <p className="hx-alert hx-alert-error" role="alert">{error}</p>}

          <section className={`hx-grid ${loading && students.length ? "is-refreshing" : ""}`}>
            {students.map((s) => <StudentCard key={s.id} card={s} onOpen={() => open(s.id)} onShortlist={() => void toggleShortlist(s)} />)}
            {loading && !students.length && Array.from({ length: 6 }, (_, i) => <div key={i} className="hx-card hx-card-ghost" aria-hidden="true" />)}
          </section>

          {!loading && !students.length && !error && <Empty tab={tab} filtered={filtersOn} minimum={data?.min_readiness ?? 75} />}

          {data && students.length < data.total && (
            <div className="hx-more">
              <button type="button" className="hx-btn hx-btn-ghost" disabled={loading} onClick={() => setPage((p) => p + 1)}>
                {loading ? "Loading…" : `Show more (${data.total - students.length} more)`}
              </button>
            </div>
          )}
        </main>
      )}

      {passwordOpen && <PasswordModal onClose={() => setPasswordOpen(false)} onDone={() => { setPasswordOpen(false); setToast("Your password is changed."); }} onError={handleError} />}
      {toast && <div className="hx-toast" role="status">{toast}</div>}
    </div>
  );
}

function Kpis({ page }: { page: TalentPage }) {
  const total = useCountUp(page.stats.total);
  const average = useCountUp(page.stats.average ?? 0);
  const ready = useCountUp(page.stats.job_ready);
  return (
    <div className="hx-kpis">
      <div className="hx-kpi"><small>Students in pool</small><strong>{Math.round(total).toLocaleString()}</strong></div>
      <div className="hx-kpi"><small>Average readiness</small><strong>{page.stats.average === null ? "—" : Math.round(average)}</strong></div>
      <div className="hx-kpi"><small>Job ready (80+)</small><strong>{Math.round(ready).toLocaleString()}</strong></div>
      <div className="hx-kpi"><small>Colleges</small><strong>{page.stats.colleges}</strong></div>
    </div>
  );
}

function StudentCard({ card, onOpen, onShortlist }: { card: TalentCard; onOpen: () => void; onShortlist: () => void }) {
  const top = useMemo(() => [...card.areas].filter((a) => a.status === "assessed" && a.score !== null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3), [card.areas]);
  const extra = card.skills.length - 4;
  return (
    <article className="hx-card">
      <div className="hx-card-top">
        <Avatar name={card.name} src={card.avatar} />
        <div className="hx-card-id">
          <h3><button type="button" onClick={onOpen}>{card.name}</button></h3>
          <p>{card.target_role || "Role not set"}</p>
          {card.interview_requested && <span className="hx-flag">✓ Interview requested</span>}
        </div>
        <ScoreRing score={card.score} size={64} stroke={6} caption="score" />
      </div>
      <p className="hx-card-meta">
        <span aria-hidden="true">🎓</span>
        {[card.college, card.degree].filter(Boolean).join(" · ") || "SkillDARA learner"}
      </p>
      {top.length > 0 && (
        <ul className="hx-mini">
          {top.map((a) => (
            <li key={a.key}>
              <span>{a.label}</span>
              <span className="hx-mini-track" aria-hidden="true"><i style={{ width: `${a.score}%` }} /></span>
              <b>{Math.round(a.score ?? 0)}</b>
            </li>
          ))}
        </ul>
      )}
      {card.skills.length > 0 && (
        <div className="hx-skills">
          {card.skills.slice(0, 4).map((s) => <span key={s}>{s}</span>)}
          {extra > 0 && <span className="hx-skill-more">+{extra}</span>}
        </div>
      )}
      <div className="hx-card-foot">
        <BandPill band={card.band} label={card.band_label} />
        <div className="hx-card-actions">
          <button type="button" className={`hx-icon-btn ${card.shortlisted ? "is-on" : ""}`} onClick={onShortlist}
            aria-pressed={card.shortlisted} aria-label={card.shortlisted ? `Remove ${card.name} from shortlist` : `Shortlist ${card.name}`}
            title={card.shortlisted ? "Shortlisted" : "Add to shortlist"}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill={card.shortlisted ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1z" /></svg>
          </button>
          <button type="button" className="hx-btn hx-btn-primary hx-btn-sm" onClick={onOpen}>View performance</button>
        </div>
      </div>
    </article>
  );
}

function Empty({ tab, filtered, minimum }: { tab: Tab; filtered: boolean; minimum: number }) {
  return (
    <div className="hx-empty">
      <div className="hx-empty-icon" aria-hidden="true">{tab === "shortlist" ? "🔖" : "🌱"}</div>
      <h3>{filtered ? "No students match these filters" : tab === "shortlist" ? "Your shortlist is empty" : "The talent pool is filling up"}</h3>
      <p>{filtered ? "Try a broader search or clear a filter."
        : tab === "shortlist" ? "Use the bookmark on any student's card to save them here."
          : `Students join automatically once their Job Readiness Score reaches ${Math.round(minimum)}. Check back soon.`}</p>
    </div>
  );
}

function PasswordModal({ onClose, onDone, onError }: { onClose: () => void; onDone: () => void; onError: (e: unknown) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next.length < 8) { setError("Use at least 8 characters for the new password."); return; }
    if (next !== confirm) { setError("The new passwords don't match."); return; }
    setBusy(true);
    setError("");
    try {
      await changePartnerPassword(current, next);
      onDone();
    } catch (e) {
      if (e instanceof SessionEnded) onError(e);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hx-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="hx-modal" role="dialog" aria-modal="true" aria-labelledby="hx-pw-title" onSubmit={submit}>
        <h2 id="hx-pw-title">Change password</h2>
        <p className="hx-dim">You'll stay signed in here; other devices are signed out.</p>
        <label className="hx-field"><span>Current password</span><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" autoFocus /></label>
        <label className="hx-field"><span>New password</span><input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></label>
        <label className="hx-field"><span>Confirm new password</span><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></label>
        {error && <p className="hx-alert hx-alert-error" role="alert">{error}</p>}
        <div className="hx-form-actions">
          <button type="button" className="hx-btn hx-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="hx-btn hx-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        </div>
      </form>
    </div>
  );
}
