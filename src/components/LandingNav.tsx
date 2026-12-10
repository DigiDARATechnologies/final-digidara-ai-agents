import "./LandingPage.css";
import { useState } from "react";

const NAV_ITEMS = [
  { id: "agents", label: "Agents" },
  { id: "journey", label: "How it works" },
  { id: "colleges", label: "For Colleges" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
];

interface LandingNavProps {
  logo: string;
  onNavigate: (id: string) => void;
  onLogin: () => void;
  onSignup: () => void;
  onHome?: () => void;
  /** On a college's own page: its logo and name take the brand's place, and SkillDARA's own links are left out. */
  college?: { name: string; logoUrl: string | null };
  /** Marks the job readiness link as the current page (on /check-your-job-readiness). */
  checkupActive?: boolean;
  /** Marks the Collaborate to Hire link as the current page (on /hire). */
  hireActive?: boolean;
}

/** The free job readiness checkup page (main.tsx -> Root.tsx). */
const CHECKUP_PATH = "/check-your-job-readiness";
/** The hiring partner portal for companies (main.tsx -> Root.tsx). */
const HIRE_PATH = "/hire";

/** Top bar shared by the landing page and the login page. Styled by LandingPage.css (.lp-nav*). */
export default function LandingNav({ logo, onNavigate, onLogin, onSignup, onHome, college, checkupActive, hireActive }: LandingNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  function go(id: string) {
    setMenuOpen(false);
    onNavigate(id);
  }

  return (
    <header className="lp-nav">
      <div className="lp-wrap lp-nav-inner">
        {college ? (
          <a className="lp-brand lp-brand-college" href="/" aria-label={`${college.name} home`}>
            {college.logoUrl && <img src={college.logoUrl} alt="" className="lp-brand-college-logo" />}
            <span className="lp-brand-college-text">
              <strong>{college.name}</strong>
              <small>on SkillDARA</small>
            </span>
          </a>
        ) : (
          <a className="lp-brand" href="/" aria-label="SkillDARA home" onClick={onHome ? (e) => { e.preventDefault(); onHome(); } : undefined}>
            <img src={logo} alt="SkillDARA" height={44} />
          </a>
        )}
        <nav className={`lp-links ${menuOpen ? "is-open" : ""}`} aria-label="Primary">
          {!college && NAV_ITEMS.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
          {!college && (
            <a className={`lp-checkup-link ${checkupActive ? "is-active" : ""}`} href={CHECKUP_PATH}
              aria-current={checkupActive ? "page" : undefined} title="Free: check your Job Readiness Score in 3 minutes">
              <span className="lp-checkup-dot" aria-hidden="true" />
              <span className="lp-pill-long">Check your Job Readiness</span><span className="lp-pill-short">Job Readiness</span>
            </a>
          )}
          {!college && (
            <a className={`lp-hire-link ${hireActive ? "is-active" : ""}`} href={HIRE_PATH}
              aria-current={hireActive ? "page" : undefined} title="For companies: hire SkillDARA's job-ready students">
              <svg className="lp-hire-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                  d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M4 9.5A2.5 2.5 0 0 1 6.5 7h11A2.5 2.5 0 0 1 20 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM4 13h16" />
              </svg>
              <span className="lp-pill-long">Collaborate to Hire</span><span className="lp-pill-short">Hire Talent</span>
            </a>
          )}
          <button type="button" className="lp-links-login" onClick={() => { setMenuOpen(false); onLogin(); }}>Login</button>
        </nav>
        <div className="lp-nav-actions">
          <button type="button" className="lp-btn lp-btn-ghost lp-hide-sm" onClick={onLogin}>Login</button>
          <button type="button" className="lp-btn lp-btn-primary" onClick={onSignup}><span className="lp-label-long">Get started free</span><span className="lp-label-short">Start free</span></button>
          <button type="button" className="lp-icon-btn lp-burger" aria-label="Toggle menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            {menuOpen ? "✕" : "☰"}
          </button>
        </div>
      </div>
    </header>
  );
}
