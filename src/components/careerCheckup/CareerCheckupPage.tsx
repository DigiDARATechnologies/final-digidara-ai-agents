/** /check-your-job-readiness — the free SkillDARA Job Readiness checkup for students.
 * Steps: intro → about you (contact details included) → 10 quick questions → report.
 * No account needed; the report reopens at ?r=<ref>&t=<token>. */
import { useEffect, useMemo, useState } from "react";
import {
  fetchConfig, fetchReport, reportPdfUrl, submitCheckup,
  type CheckupConfig, type Profile, type Report,
} from "../../lib/careerCheckupApi";
import LandingNav from "../LandingNav";
import navLogo from "../../assets/skilldara-logo.png";
import "./CareerCheckup.css";

type Step = "intro" | "about" | "quiz" | "result";

const EMPTY: Profile = { name: "", mobile: "", email: "", college: "", degree: "", year: "", target_role: "", city: "", worry: "", source: "" };

const BAND_COLOR: Record<string, string> = {
  not_ready: "#ef4444", developing: "#f59e0b", almost_ready: "#3b82f6", job_ready: "#22c55e",
};

/** Icon and colour for each of the five areas. */
const AREA_STYLE: Record<string, { icon: string; color: string; soft: string }> = {
  tech: { icon: "💻", color: "#4f46e5", soft: "#eef2ff" },
  apt: { icon: "🧮", color: "#ea580c", soft: "#fff7ed" },
  comm: { icon: "🗣️", color: "#db2777", soft: "#fdf2f8" },
  intv: { icon: "📄", color: "#0d9488", soft: "#f0fdfa" },
  proj: { icon: "🚀", color: "#7c3aed", soft: "#f5f3ff" },
};

const AGENT_STYLE: Record<string, { icon: string; color: string }> = {
  "coding-practice": { icon: "</>", color: "#3b82f6" },
  "aptitude-trainer": { icon: "🧮", color: "#f59e0b" },
  "communication-coach": { icon: "💬", color: "#ec4899" },
  "mock-interview": { icon: "🎙️", color: "#8b5cf6" },
  "resume-builder": { icon: "📄", color: "#14b8a6" },
  "job-agent": { icon: "🔍", color: "#0ea5e9" },
  "capstone-project": { icon: "🎓", color: "#22c55e" },
  "ai-certification": { icon: "🏅", color: "#d946ef" },
};

const scoreColor = (s: number) => (s >= 15 ? "#22c55e" : s >= 9 ? "#f59e0b" : "#ef4444");

export default function CareerCheckupPage() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [config, setConfig] = useState<CheckupConfig | null>(null);
  const [step, setStep] = useState<Step>("intro");
  const [profile, setProfile] = useState<Profile>({ ...EMPTY, source: (params.get("src") || "").slice(0, 80) });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [qIndex, setQIndex] = useState(0);
  const [age, setAge] = useState(false);
  const [contact, setContact] = useState(true);
  const [channels, setChannels] = useState<string[]>(["whatsapp", "email"]);
  const [report, setReport] = useState<Report | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Check your Job Readiness Score – Free in 3 minutes | SkillDARA";
    const ref = params.get("r");
    const t = params.get("t");
    if (ref && t) {
      fetchReport(ref, t).then((r) => { setReport(r); setToken(t); setStep("result"); }).catch(() => undefined);
    }
    fetchConfig().then(setConfig).catch((e: Error) => setError(e.message));
  }, [params]);

  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step, qIndex]);

  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setProfile((p) => ({ ...p, [k]: e.target.value }));

  const totalSteps = config ? config.questions.length : 10;
  const done = Object.keys(answers).length;

  function aboutError(): string {
    if (profile.name.trim().length < 2) return "Please enter your name.";
    if (!/^\+?\d{10,15}$/.test(profile.mobile.replace(/[\s-]/g, ""))) return "Please enter a valid 10-digit mobile number.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(profile.email.trim())) return "Please enter a valid email address.";
    if (profile.college.trim().length < 2) return "Please enter your college name.";
    if (!profile.year) return "Please choose your year of study.";
    if (profile.degree.trim().length < 2) return "Please enter your degree and branch.";
    if (profile.target_role.trim().length < 2) return "Please enter the job you want.";
    return "";
  }

  /** Sends everything once the last question is answered; the report opens straight away. */
  async function submit(finalAnswers: Record<string, string>) {
    setError("");
    setBusy(true);
    try {
      const r = await submitCheckup({
        profile: { ...profile, mobile: profile.mobile.replace(/[\s-]/g, "") }, answers: finalAnswers, proof: {},
        consent: { age_confirmed: age, contact: contact && age, channels: contact && age ? channels : [] },
      });
      setReport(r);
      setToken(r.view_token || "");
      window.history.replaceState({}, "", `/check-your-job-readiness?r=${r.ref}&t=${r.view_token}`);
      setStep("result");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!config && step !== "result") {
    return <Shell><div className="cc-card cc-center">{error ? <p className="cc-error">{error}</p> : <p>Loading…</p>}</div></Shell>;
  }

  const stepNo = step === "about" ? 1 : 2;

  return (
    <Shell wide={step === "intro" || step === "result"}>
      {(step === "about" || step === "quiz") && (
        <div className="cc-stepper">
          {["About you", "10 questions", "Your report"].map((label, i) => (
            <div key={label} className={`cc-stepper-item ${stepNo > i + 1 ? "is-done" : stepNo === i + 1 ? "is-on" : ""}`}>
              <span>{stepNo > i + 1 ? "✓" : i + 1}</span>{label}
            </div>
          ))}
        </div>
      )}

      {step === "intro" && config && (
        <>
          <section className="cc-hero">
            <div className="cc-hero-text">
              <span className="cc-pill"><span className="cc-pill-dot" />Free · 3 minutes · No sign-up</span>
              <h1 className="cc-title">Check your <span>Job Readiness Score</span></h1>
              <p className="cc-lead">Find out how <b>job-ready</b> you really are. Get your <b>Job-Ready Score</b> out of 100, your strong and weak areas, and a personal 4-week plan to improve.</p>
              <div className="cc-hero-cta">
                <button className="cc-btn cc-btn-lg" onClick={() => setStep("about")}>Start my free checkup →</button>
              </div>
              <div className="cc-trust">
                <span>⏱️ 3 minutes</span><span>📄 Free PDF report</span><span>🔒 No sign-up</span>
              </div>
            </div>
            <div className="cc-hero-visual" aria-hidden="true">
              <div className="cc-preview">
                <div className="cc-preview-head">
                  <ScoreRing total={72} band="almost_ready" small />
                  <div>
                    <small>Sample report</small>
                    <b>Job-Ready Score</b>
                    <span className="cc-band cc-band-sm" style={{ background: BAND_COLOR.almost_ready }}>Almost ready</span>
                  </div>
                </div>
                {[["tech", 16], ["apt", 12], ["comm", 15], ["intv", 11], ["proj", 18]].map(([k, v]) => (
                  <div key={k} className="cc-preview-row">
                    <span>{AREA_STYLE[k as string].icon}</span>
                    <div className="cc-bar"><div style={{ width: `${(v as number) * 5}%`, background: AREA_STYLE[k as string].color }} /></div>
                  </div>
                ))}
              </div>
              <div className="cc-float cc-float-1">🎯 4-week plan</div>
              <div className="cc-float cc-float-2">🤖 AI suggestions</div>
            </div>
          </section>

          <section className="cc-section">
            <h2 className="cc-section-title">What we check</h2>
            <div className="cc-areas">
              {config.areas.map((a) => (
                <div key={a.key} className="cc-area" style={{ background: AREA_STYLE[a.key].soft }}>
                  <span className="cc-area-icon" style={{ background: AREA_STYLE[a.key].color }}>{AREA_STYLE[a.key].icon}</span>
                  <b>{a.label}</b>
                </div>
              ))}
            </div>
          </section>

          <section className="cc-section">
            <h2 className="cc-section-title">How it works</h2>
            <div className="cc-how">
              {[["1", "Answer 10 quick questions", "About your skills, practice, resume and goals. No right or wrong answers."],
                ["2", "Get your Job-Ready Score", "See your score out of 100 and where you are strong or need work."],
                ["3", "Follow your 4-week plan", "Personal actions and the SkillDARA agents that will help you most."]].map(([n, t, d]) => (
                <div key={n} className="cc-how-card">
                  <span className="cc-how-num">{n}</span>
                  <b>{t}</b>
                  <p>{d}</p>
                </div>
              ))}
            </div>
            <div className="cc-center"><button className="cc-btn cc-btn-lg" onClick={() => setStep("about")}>Start my free checkup →</button></div>
          </section>
        </>
      )}

      {step === "about" && config && (
        <section className="cc-card cc-form-card">
          <div className="cc-card-head"><span className="cc-card-icon">👋</span><div><h2>First, tell us about you</h2><p className="cc-muted">One quick form, then 10 questions and your report.</p></div></div>
          <div className="cc-grid">
            <label>Full name<input value={profile.name} onChange={set("name")} maxLength={120} autoComplete="name" /></label>
            <label>Mobile number<input value={profile.mobile} onChange={set("mobile")} inputMode="tel" maxLength={16} autoComplete="tel" placeholder="10-digit mobile" /></label>
            <label>Email<input value={profile.email} onChange={set("email")} type="email" maxLength={255} autoComplete="email" /></label>
            <label>City<input value={profile.city} onChange={set("city")} maxLength={80} placeholder="Optional" /></label>
            <label className="cc-span2">College name<input value={profile.college} onChange={set("college")} maxLength={200} /></label>
            <label>Year of study
              <select value={profile.year} onChange={set("year")}>
                <option value="">Choose…</option>
                {config.years.map((y) => <option key={y}>{y}</option>)}
              </select>
            </label>
            <label>Degree & branch
              <input value={profile.degree} onChange={set("degree")} placeholder="e.g. B.E. Computer Science" maxLength={120} />
            </label>
            <label className="cc-span2">Job you want
              <input value={profile.target_role} onChange={set("target_role")} placeholder="e.g. Software Developer, Data Analyst, HR" maxLength={120} />
            </label>
          </div>
          <p className="cc-label">What worries you most about getting a job? <span className="cc-muted">(optional)</span></p>
          <div className="cc-chips">
            {config.worries.map((w) => (
              <button key={w.key} className={`cc-chip ${profile.worry === w.key ? "is-on" : ""}`}
                onClick={() => setProfile((p) => ({ ...p, worry: p.worry === w.key ? "" : w.key }))}>{w.label}</button>
            ))}
          </div>
          <div className="cc-consent">
            <label className="cc-check"><input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} /> I am 18 years or older.</label>
            <label className={`cc-check ${age ? "" : "is-off"}`}>
              <input type="checkbox" disabled={!age} checked={contact && age} onChange={(e) => setContact(e.target.checked)} />
              SkillDARA may contact me about my report and career guidance by:
            </label>
            {age && contact && (
              <div className="cc-channels">
                {[["whatsapp", "WhatsApp"], ["phone", "Phone"], ["email", "Email"]].map(([k, l]) => (
                  <label key={k}><input type="checkbox" checked={channels.includes(k)}
                    onChange={(e) => setChannels((c) => (e.target.checked ? [...c, k] : c.filter((x) => x !== k)))} /> {l}</label>
                ))}
              </div>
            )}
            {!age && <p className="cc-muted">Under 18? You still get your full report; we just won't contact you.</p>}
          </div>
          {error && <p className="cc-error">{error}</p>}
          <div className="cc-nav">
            <button className="cc-btn-ghost" onClick={() => setStep("intro")}>← Back</button>
            <button className="cc-btn" onClick={() => {
              const msg = aboutError();
              if (msg) return setError(msg);
              setError(""); setStep("quiz");
            }}>Start the 10 questions →</button>
          </div>
        </section>
      )}

      {step === "quiz" && config && (() => {
        const q = config.questions[qIndex];
        const area = config.areas.find((a) => a.key === q.area)?.label;
        const st = AREA_STYLE[q.area];
        const last = qIndex === config.questions.length - 1;
        const next = (all: Record<string, string> = answers) => (last ? void submit(all) : setQIndex(qIndex + 1));
        return (
          <section className="cc-card cc-quiz" key={q.id}>
            <div className="cc-quiz-top">
              <span className="cc-area-chip" style={{ background: st.soft, color: st.color }}>{st.icon} {area}</span>
              <span className="cc-muted">Question {qIndex + 1} of {config.questions.length}</span>
            </div>
            <div className="cc-progress"><div className="cc-progress-bar" style={{ width: `${Math.round((done / totalSteps) * 100)}%` }} /></div>
            <h2 className="cc-question">{q.text}</h2>
            <div className="cc-options">
              {q.options.map((o, i) => (
                <button key={o.id} disabled={busy} className={`cc-option ${answers[q.id] === o.id ? "is-on" : ""}`} onClick={() => {
                  const all = { ...answers, [q.id]: o.id };
                  setAnswers(all);
                  setTimeout(() => next(all), 250);
                }}>
                  <span className="cc-option-key">{"ABC"[i]}</span>{o.text}
                </button>
              ))}
            </div>
            {busy && <p className="cc-preparing"><span className="cc-spinner" /> Preparing your report…</p>}
            {error && <p className="cc-error">{error}</p>}
            <div className="cc-nav">
              <button className="cc-btn-ghost" disabled={busy} onClick={() => { setError(""); if (qIndex === 0) setStep("about"); else setQIndex(qIndex - 1); }}>← Back</button>
              {answers[q.id] && (
                <button className="cc-btn" disabled={busy} onClick={() => next()}>
                  {last ? (busy ? "Preparing…" : "Get my Job-Ready Score →") : "Next →"}
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {step === "result" && report && <ReportView report={report} token={token} />}
    </Shell>
  );
}

function Shell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="cc-page">
      {/* The site's own navbar. Its section links open the home page and scroll there
          (LandingPage reads lp_scroll); Login and Get started go to the sign-in page. */}
      <div className="lp lp-force-light cc-nav-host">
        <LandingNav
          logo={navLogo}
          checkupActive
          onNavigate={(id) => { try { sessionStorage.setItem("lp_scroll", id); } catch { /* storage blocked */ } window.location.href = "/"; }}
          onLogin={() => { window.location.href = "/login"; }}
          onSignup={() => { window.location.href = "/login"; }}
        />
      </div>
      <div className="cc-bg" aria-hidden="true"><span /><span /></div>
      <main className={`cc-main ${wide ? "cc-main-wide" : ""}`}>{children}</main>
      <footer className="cc-foot">© SkillDARA · AI agents to get you job-ready · <a href="/">skilldara.com</a></footer>
    </div>
  );
}

export function ScoreRing({ total, band, small = false }: { total: number; band: string; small?: boolean }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const color = BAND_COLOR[band] || "#17348e";
  return (
    <svg viewBox="0 0 130 130" className={`cc-ring ${small ? "cc-ring-sm" : ""}`} role="img" aria-label={`Score ${total} out of 100`}>
      <circle cx="65" cy="65" r={r} fill="none" stroke="rgba(148,163,184,.25)" strokeWidth="11" />
      <circle cx="65" cy="65" r={r} fill="none" stroke={color} strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${(c * total) / 100} ${c}`} transform="rotate(-90 65 65)" className="cc-ring-arc" />
      <text x="65" y="68" textAnchor="middle" className="cc-ring-num">{total}</text>
      <text x="65" y="88" textAnchor="middle" className="cc-ring-sub">out of 100</text>
    </svg>
  );
}

export function ReportView({ report, token, admin = false }: { report: Report; token?: string; admin?: boolean }) {
  const color = BAND_COLOR[report.band] || "#17348e";
  return (
    <section className="cc-report">
      {/* 1. Overall result, centred */}
      <div className="cc-result-hero" style={{ ["--band" as string]: color }}>
        {!admin && <p className="cc-result-hi">Hi {report.name.split(" ")[0]} 👋 here is your result</p>}
        <ScoreRing total={report.total} band={report.band} />
        <h2>Job-Ready Score</h2>
        <span className="cc-band" style={{ background: color }}>{report.band_label}</span>
        <p className="cc-result-summary">{report.summary}</p>
        {!admin && token && (
          <a className="cc-btn cc-btn-white" href={reportPdfUrl(report.ref, token)}>⬇ Download PDF report</a>
        )}
      </div>

      {/* 2. Recommended agents, right after the overall result */}
      <div className="cc-card cc-reco">
        <h3 className="cc-center">🤖 Recommended SkillDARA agents for you</h3>
        <p className="cc-muted cc-center">Based on your weakest areas, these will help you improve fastest.</p>
        <div className="cc-agents">
          {report.agents.map((a) => {
            const st = AGENT_STYLE[a.id] || { icon: "★", color: "#4f46e5" };
            return (
              <div key={a.id} className="cc-agent">
                <span className="cc-agent-icon" style={{ background: st.color }}>{st.icon}</span>
                <b>{a.name}</b>
                <p>{a.why}</p>
                {!admin && <a className="cc-btn cc-btn-sm" href={a.url}>Start now →</a>}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Area breakdown */}
      <div className="cc-card">
        <h3>📊 Your score by area</h3>
        <div className="cc-area-scores">
          {report.areas.map((a) => {
            const st = AREA_STYLE[a.key] || { icon: "•", color: "#4f46e5", soft: "#eef2ff" };
            return (
              <div key={a.key} className="cc-area-score">
                <span className="cc-area-icon cc-area-icon-sm" style={{ background: st.soft }}>{st.icon}</span>
                <div className="cc-area-score-body">
                  <div className="cc-area-score-top"><span>{a.label}</span><b style={{ color: scoreColor(a.score) }}>{a.score}<small>/20</small></b></div>
                  <div className="cc-bar"><div style={{ width: `${a.score * 5}%`, background: scoreColor(a.score) }} /></div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="cc-two">
          <div className="cc-tag-box cc-good"><b>💪 Your strengths</b>{report.strengths.join(" · ")}</div>
          <div className="cc-tag-box cc-focus"><b>🎯 Focus on</b>{report.priorities.join(" · ")}</div>
        </div>
      </div>

      {report.proof_total > 0 && (
        <div className="cc-card">
          <h3>🎯 Reality check · {report.proof_correct}/{report.proof_total} check questions right</h3>
          {report.reality.map((x) => <p key={x.area} className={`cc-reality cc-${x.kind}`}>{x.text}</p>)}
        </div>
      )}

      {/* 4. Actions and plan */}
      <div className="cc-card">
        <h3>✅ 3 things to start this month</h3>
        <div className="cc-actions">
          {report.actions.map((a, i) => <div key={a} className="cc-action"><span>{i + 1}</span><p>{a}</p></div>)}
        </div>
        <h3>🗓️ Your 4-week plan</h3>
        <div className="cc-timeline">
          {report.plan.map((p, i) => (
            <div key={i} className="cc-week"><span className="cc-week-dot">W{i + 1}</span><b>Week {i + 1}</b><p>{p}</p></div>
          ))}
        </div>
      </div>

      <div className="cc-next">
        <div><b>Next step</b><p>{report.next_step}</p></div>
        {!admin && <a className="cc-btn cc-btn-white" href="/login">Create my free account →</a>}
      </div>
      {!admin && <p className="cc-muted cc-center cc-ref">Report ref {report.ref} · Bookmark this page to see your report again.</p>}
    </section>
  );
}
