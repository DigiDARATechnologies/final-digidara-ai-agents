import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { googleAuthUrl } from "../lib/authApi";
import LegalModal from "./LegalModal";
import ForgotPasswordModal from "./ForgotPasswordModal";
import lightBgLogo from "../assets/skilldara-logo.png";
import LandingNav from "./LandingNav";
import AgentIcon from "./AgentIcon";
import { AGENTS } from "../data/landingAgents";
import { collegeLogoUrl, type CollegePage } from "../lib/orgApi";
import { googleViaMainUrl, isCollegeSubdomain, startGoogleOnce } from "../lib/college";
import { collegeFont, inkOn, readableOnWhite } from "../lib/collegeFonts";
import "./LoginOverlay.css";

interface LoginOverlayProps {
  onBack?: () => void;
  /** Signing in on a college's own page: its look, and what joining shares. */
  college?: CollegePage | null;
  onAuthenticate: (
    mode: "login" | "signup",
    details: { name: string; email: string; mobile: string; password: string; consent: boolean },
  ) => Promise<string | null>;
}

const GOOGLE_OAUTH_STATE_KEY = "digidara_google_oauth_state";
// DPDP Act 2023: the OAuth redirect leaves this page before we can send
// consent along with the signup call, so the affirmative checkbox state is
// carried across the redirect the same way `state` is, and read back by
// App.tsx once Google returns control to us.
export const GOOGLE_OAUTH_CONSENT_KEY = "digidara_google_oauth_consent";

function startGoogleSignIn(consent: boolean) {
  const state = crypto.randomUUID();
  sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, state);
  sessionStorage.setItem(GOOGLE_OAUTH_CONSENT_KEY, consent ? "1" : "0");
  window.location.href = googleAuthUrl(state);
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 3l18 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M10.6 5.2A11.6 11.6 0 0 1 12 5c7 0 11 7 11 7a14.5 14.5 0 0 1-3.9 4.3M6.6 6.6C3.7 8.4 1 12 1 12s4 7 11 7c1.4 0 2.7-.27 3.9-.73" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const ROW_A = AGENTS.slice(0, 4);
const ROW_B = AGENTS.slice(4);

function AgentCard({ item }: { item: (typeof AGENTS)[number] }) {
  return (
    <article className="lg-card" style={{ "--c": item.color } as CSSProperties}>
      <div className="lg-card-head">
        <span className="lg-card-icon"><AgentIcon name={item.icon} size="1.2em" /></span>
        <div><h3>{item.name}</h3><small>{item.cat}</small></div>
      </div>
      <p>{item.text}</p>
    </article>
  );
}

function BrandPanel() {
  return (
    <section className="lg-copy">
      <div className="lg-copy-head">
        <h2>One account. <span className="lp-grad">Eight AI agents.</span></h2>
        <p>Everything you need to practise, get certified and get hired.</p>
      </div>
      <div className="lg-rows" aria-hidden="true">
        <div className="lg-row lg-row-a">
          <div className="lg-track">
            {[0, 1].map((k) => <div key={k} className="lg-group">{ROW_A.map((a) => <AgentCard key={a.name} item={a} />)}</div>)}
          </div>
        </div>
        <div className="lg-row lg-row-b">
          <div className="lg-track">
            {[0, 1].map((k) => <div key={k} className="lg-group">{ROW_B.map((a) => <AgentCard key={a.name} item={a} />)}</div>)}
          </div>
        </div>
      </div>
      <p className="lg-note">Start free with 25 coins. No setup needed.</p>
    </section>
  );
}

/** A college's page: its logo, name and welcome line, and what joining it shares (joining is consent). */
function CollegePanel({ college }: { college: CollegePage }) {
  return (
    <section className="lg-copy lg-college">
      <div className="lg-copy-head">
        {college.has_logo && (
          <div className="lg-college-logo-tile">
            <img className="lg-college-logo" src={collegeLogoUrl(college.slug)} alt={`${college.name} logo`} />
          </div>
        )}
        <h2>{college.name}</h2>
        <p>{college.welcome_text || "Your college uses SkillDARA to help every student get placement-ready."}</p>
      </div>
      <p className="lg-note lg-college-note">
        Sign in or create your account, then join {college.name}
        {college.email_join ? " in one click with the college email your staff added" : " with the join code your staff gave you (for the email they added)"}.
        When you join, {college.name}'s admins and staff see your readiness, levels, activity and chats. You can leave at any time.
      </p>
      <p className="lg-college-powered">Powered by <img src={lightBgLogo} alt="SkillDARA" height={22} /></p>
    </section>
  );
}

export default function LoginOverlay({ onAuthenticate, onBack, college }: LoginOverlayProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [legalTab, setLegalTab] = useState<"terms" | "privacy" | null>(null);
  const [consent, setConsent] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [notice, setNotice] = useState("");
  // The small sign-in window opened from a college page goes straight to Google.
  useEffect(() => {
    if (!college && startGoogleOnce()) startGoogleSignIn(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const font = useMemo(() => collegeFont(college?.font_family), [college?.font_family]);
  const theme: CSSProperties | undefined = college ? {
    ...(college.brand_color ? {
      "--college-color": college.brand_color, "--college-ink": inkOn(college.brand_color),
      "--lp-accent": readableOnWhite(college.brand_color), "--lp-blue": readableOnWhite(college.brand_color),
      "--college-text": readableOnWhite(college.brand_color),
    } : {}),
    ...(font ? { fontFamily: font.stack } : {}),
  } as CSSProperties : undefined;

  function switchMode(next: "login" | "signup") {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMobile = mobile.trim();
    if ((mode === "signup" && (!trimmedName || !trimmedMobile)) || !trimmedEmail || !password) return;
    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (mode === "signup" && !consent) {
      setError("Please accept the Terms of Service and Privacy Policy to continue.");
      return;
    }
    setSubmitting(true);
    const result = await onAuthenticate(mode, { name: trimmedName, email: trimmedEmail, mobile: trimmedMobile, password, consent });
    setSubmitting(false);
    setError(result ?? "");
  }

  // No consent box needed for Google: a new Google account that has not
  // ticked it is asked for consent on the onboarding screen instead.
  function handleGoogleClick() {
    // Google returns only to registered addresses, so on a college's own
    // subdomain sign-in happens on www, which hands the session back.
    if (college && isCollegeSubdomain()) {
      // A small window, so this page stays on the college's address; if the
      // browser blocks it, the whole page goes and comes back instead.
      const left = Math.max(0, window.screenX + (window.outerWidth - 520) / 2);
      const top = Math.max(0, window.screenY + (window.outerHeight - 680) / 2);
      const popup = window.open(googleViaMainUrl(college.slug, true), "skilldara-google", `popup,width=520,height=680,left=${left},top=${top}`);
      if (!popup) { window.location.href = googleViaMainUrl(college.slug); return; }
      setNotice("Finish signing in with Google in the window that opened. This page signs you in by itself.");
      return;
    }
    startGoogleSignIn(consent);
  }

  return (
    <div className={`login-overlay lp lp-force-light${college ? " lg-is-college" : ""}`} id="loginOverlay"
      style={theme}>
      <LandingNav
        logo={lightBgLogo}
        college={college ? { name: college.name, logoUrl: college.has_logo ? collegeLogoUrl(college.slug) : null } : undefined}
        onHome={onBack}
        onNavigate={(id) => { sessionStorage.setItem("lp_scroll", id); onBack?.(); }}
        onLogin={() => switchMode("login")}
        onSignup={() => switchMode("signup")}
      />
      <div className="lg-main">
        {college ? <CollegePanel college={college} /> : <BrandPanel />}

        <div className="lg-form-panel">
          <div className="login-card">

            <h1>{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
            <p className="login-sub">
              {mode === "signup"
                ? "Start free and put every specialized AI agent to work."
                : college ? `Log in to ${college.name} on SkillDARA.` : "Log in to pick up where your agents left off."}
            </p>

            <button type="button" className="btn btn-outline btn-full google-btn" onClick={handleGoogleClick}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
                <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
                <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
                <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.59-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
              </svg>
              Continue with Google
            </button>
            <div className="auth-divider"><span>or continue with email</span></div>

            <form onSubmit={handleSubmit}>
              {mode === "signup" && (
                <label className="field">
                  <span>Full Name</span>
                  <input type="text" placeholder="e.g. Priya Sharma" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
              )}
              <label className="field">
                <span>Email Address</span>
                <input
                  type="email"
                  placeholder="you@company.com"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {mode === "signup" && (
                <label className="field">
                  <span>Mobile Number</span>
                  <input type="tel" placeholder="e.g. +91 98765 43210" required autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
                </label>
              )}
              <label className="field">
                <span>Password</span>
                <div className="password-field">
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                    required
                    minLength={mode === "signup" ? 8 : undefined}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <EyeIcon open={showPassword} />
                  </button>
                </div>
              </label>
              {mode === "signup" && (
                <label className="field">
                  <span>Re-Enter Password</span>
                  <div className="password-field">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Re-enter your password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      <EyeIcon open={showConfirmPassword} />
                    </button>
                  </div>
                </label>
              )}

              {mode === "login" && (
                <div className="login-form-row">
                  <button type="button" className="link-btn" onClick={() => setForgotOpen(true)}>Forgot password?</button>
                </div>
              )}

              {mode === "signup" && (
                <label className="field consent-field">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    I have read and agree to the SkillDARA{" "}
                    <button type="button" className="link-btn" onClick={() => setLegalTab("terms")}>Terms of Service</button>
                    {" "}and{" "}
                    <button type="button" className="link-btn" onClick={() => setLegalTab("privacy")}>Privacy Policy</button>,
                    and consent to the collection and use of my personal data as described there.
                  </span>
                </label>
              )}

              {notice && !error && <p className="form-notice" role="status">{notice}</p>}
              {error && <p className="form-error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary btn-full" disabled={submitting || (mode === "signup" && !consent)}>
                {submitting ? "Please wait…" : mode === "signup" ? "Create Account" : "Log In"}
              </button>
            </form>

            <p className="login-switch">
              {mode === "login" ? (
                <>First time here? <button type="button" className="link-btn" onClick={() => switchMode("signup")}>Sign up instead</button>.</>
              ) : (
                <>Already have an account? <button type="button" className="link-btn" onClick={() => switchMode("login")}>Log in instead</button>.</>
              )}
            </p>

            {mode === "login" && (
              <p className="login-foot">
                By continuing you agree to the SkillDARA{" "}
                <button type="button" className="link-btn" onClick={() => setLegalTab("terms")}>Terms of Service</button>
                {" "}&amp;{" "}
                <button type="button" className="link-btn" onClick={() => setLegalTab("privacy")}>Privacy Policy</button>.
              </p>
            )}
          </div>
        </div>
      </div>
      {forgotOpen && (
        <ForgotPasswordModal
          open
          initialEmail={email}
          onClose={() => setForgotOpen(false)}
          onDone={(resetEmail, message) => {
            setForgotOpen(false);
            setMode("login");
            setEmail(resetEmail);
            setPassword("");
            setError("");
            setNotice(message);
          }}
        />
      )}
      <LegalModal open={legalTab !== null} initialTab={legalTab ?? "terms"} onClose={() => setLegalTab(null)} />
    </div>
  );
}
