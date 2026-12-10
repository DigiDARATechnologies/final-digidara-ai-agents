/** /hire — the SkillDARA hiring partner portal.
 *
 * Not signed in: the partner login (username and password from the SkillDARA team)
 * and "Begin collaboration", the request form that is emailed to the team. Once the
 * team approves a request they hand over the login. Signed in: the talent pool of
 * learners at or above the job readiness threshold (HireDashboard). */
import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import LandingNav from "../LandingNav";
import navLogo from "../../assets/skilldara-logo.png";
import {
  fetchHiringConfig, fetchPartner, partnerLogin, partnerToken, setPartnerToken, SessionEnded,
  type HiringConfig, type Partner,
} from "../../lib/hiringApi";
import HireApply from "./HireApply";
import "./Hire.css";

const HireDashboard = lazy(() => import("./HireDashboard"));

type View = "loading" | "login" | "apply" | "applied" | "app";

const DEFAULT_CONFIG: HiringConfig = {
  min_readiness: 75,
  company_sizes: ["1-10", "11-50", "51-200", "201-1000", "1001-5000", "5000+"],
  employment_types: [
    { key: "full_time", label: "Full-time" }, { key: "internship", label: "Internship" },
    { key: "contract", label: "Contract" }, { key: "part_time", label: "Part-time" },
  ],
};

function initialView(): View {
  if (partnerToken()) return "loading";
  return new URLSearchParams(window.location.search).has("apply") ? "apply" : "login";
}

export default function HirePortal() {
  const [view, setView] = useState<View>(initialView);
  const [partner, setPartner] = useState<Partner | null>(null);
  const [config, setConfig] = useState<HiringConfig>(DEFAULT_CONFIG);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    document.title = "Hire job-ready talent | SkillDARA Hiring Partners";
    fetchHiringConfig().then(setConfig).catch(() => undefined);
    if (!partnerToken()) return;
    fetchPartner()
      .then((p) => { setPartner(p); setView("app"); })
      .catch((e) => {
        if (e instanceof SessionEnded) setPartnerToken(null);
        setNotice(e instanceof SessionEnded ? e.message : "");
        setView("login");
      });
  }, []);

  useEffect(() => {
    if (view === "login" || view === "apply" || view === "applied") window.scrollTo({ top: 0, behavior: "smooth" });
    if (view === "apply") window.history.replaceState({}, "", "/hire?apply");
    else if (view === "login") window.history.replaceState({}, "", "/hire");
  }, [view]);

  function signOut(message = "") {
    setPartnerToken(null);
    setPartner(null);
    setNotice(message);
    setView("login");
    window.history.replaceState({}, "", "/hire");
  }

  if (view === "app" && partner) {
    return (
      <Suspense fallback={<div className="hx-page hx-center-fill"><span className="hx-spinner" aria-label="Loading" /></div>}>
        <HireDashboard partner={partner} onSignOut={signOut} />
      </Suspense>
    );
  }

  return (
    <Shell>
      {view === "loading" && <div className="hx-center-fill"><span className="hx-spinner" aria-label="Loading" /></div>}
      {view === "login" && (
        <LoginScreen config={config} notice={notice} onApply={() => setView("apply")}
          onSignedIn={(p) => { setNotice(""); setPartner(p); setView("app"); }} />
      )}
      {view === "apply" && <HireApply config={config} onBack={() => setView("login")} onDone={() => setView("applied")} />}
      {view === "applied" && <Applied onBack={() => setView("login")} />}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="hx-page">
      <div className="lp lp-force-light hx-nav-host">
        <LandingNav
          logo={navLogo}
          hireActive
          onNavigate={(id) => { try { sessionStorage.setItem("lp_scroll", id); } catch { /* storage blocked */ } window.location.href = "/"; }}
          onLogin={() => { window.location.href = "/login"; }}
          onSignup={() => { window.location.href = "/login"; }}
        />
      </div>
      <div className="hx-bg" aria-hidden="true"><span /><span /><span /></div>
      <main className="hx-main">{children}</main>
      <footer className="hx-foot">
        <span>© SkillDARA · Hiring Partners</span>
        <a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/">skilldara.com</a>
      </footer>
    </div>
  );
}

const FEATURES = [
  { icon: "🎯", title: "Only job-ready students", text: "Every profile has a verified Job Readiness Score at or above the bar — no noise." },
  { icon: "📊", title: "Explainable performance", text: "Coding, interview, aptitude, communication, resume, projects and certification — scored by our AI agents." },
  { icon: "🤝", title: "We arrange the interviews", text: "Shortlist and ask for an interview; our placement team connects you with the student." },
];

function LoginScreen({ config, notice, onApply, onSignedIn }: {
  config: HiringConfig; notice: string; onApply: () => void; onSignedIn: (partner: Partner) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bar = Math.round(config.min_readiness);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) { setError("Enter the username and password we sent you."); return; }
    setBusy(true);
    setError("");
    try {
      onSignedIn(await partnerLogin(username.trim(), password));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="hx-hero">
        <div className="hx-hero-copy">
          <span className="hx-eyebrow"><span className="hx-eyebrow-dot" />SkillDARA for companies</span>
          <h1 className="hx-title">Collaborate with us.<br /><span>Hire job-ready talent.</span></h1>
          <p className="hx-lead">
            SkillDARA trains students with AI agents and scores how ready they are for the job. Students who reach a
            <b> {bar}%+ Job Readiness Score</b> move into our talent pool automatically — ready for you to meet.
          </p>
          <ul className="hx-features">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <span className="hx-feature-icon" aria-hidden="true">{f.icon}</span>
                <div><b>{f.title}</b><p>{f.text}</p></div>
              </li>
            ))}
          </ul>
          <div className="hx-proof">
            <div><strong>{bar}%+</strong><small>Minimum job readiness</small></div>
            <div><strong>7</strong><small>Skill areas assessed</small></div>
            <div><strong>AI</strong><small>Verified, not self-reported</small></div>
          </div>
        </div>

        <div className="hx-login-card">
          <div className="hx-login-head">
            <span className="hx-login-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M4 9.5A2.5 2.5 0 0 1 6.5 7h11A2.5 2.5 0 0 1 20 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM4 13h16" /></svg>
            </span>
            <div>
              <h2>Partner login</h2>
              <p>Use the username and password the SkillDARA team sent you.</p>
            </div>
          </div>
          {notice && <p className="hx-alert hx-alert-info" role="status">{notice}</p>}
          <form onSubmit={submit} noValidate>
            <label className="hx-field">
              <span>Username</span>
              <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="e.g. acmetech" autoCapitalize="none" spellCheck={false} />
            </label>
            <label className="hx-field">
              <span>Password</span>
              <div className="hx-password">
                <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="••••••••••••" />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button>
              </div>
            </label>
            {error && <p className="hx-alert hx-alert-error" role="alert">{error}</p>}
            <button className="hx-btn hx-btn-primary hx-btn-block" disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
          </form>
          <div className="hx-divider"><span>New to SkillDARA hiring?</span></div>
          <button type="button" className="hx-btn hx-btn-collab hx-btn-block" onClick={onApply}>
            Begin collaboration <span aria-hidden="true">→</span>
          </button>
          <p className="hx-fine">Tell us about your company and roles. Our team reviews every request and emails your login, usually within 1–2 business days.</p>
        </div>
      </section>

      <section className="hx-steps-band">
        <h2>How collaboration works</h2>
        <ol className="hx-steps">
          {[
            ["Begin collaboration", "Share your company details and the roles you are hiring for."],
            ["We review", "Our partnerships team checks every request personally."],
            ["Get your login", "Once approved, we email a username and password for this portal."],
            ["Meet the talent", "Browse students with 75%+ readiness, shortlist, and ask us to set up interviews."],
          ].map(([title, text], i) => (
            <li key={title}><span className="hx-step-n">{i + 1}</span><b>{title}</b><p>{text.replace("75%", `${bar}%`)}</p></li>
          ))}
        </ol>
      </section>
    </>
  );
}

function Applied({ onBack }: { onBack: () => void }) {
  return (
    <section className="hx-applied">
      <div className="hx-applied-icon" aria-hidden="true">✓</div>
      <h1>Thank you — your request is with our team</h1>
      <p>
        We've emailed our partnerships team with your details and sent you a copy. Once your collaboration is approved
        we'll email your partner portal <b>username and password</b>, usually within 1–2 business days.
      </p>
      <div className="hx-applied-next">
        <div><span>1</span>Our team reviews your request</div>
        <div><span>2</span>You receive your login by email</div>
        <div><span>3</span>Log in and meet job-ready students</div>
      </div>
      <button type="button" className="hx-btn hx-btn-ghost" onClick={onBack}>Back to partner login</button>
    </section>
  );
}
