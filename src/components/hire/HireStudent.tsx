/** One student's full performance for a hiring partner: readiness, every area the
 * AI agents measured, the trend over time, strengths, skills, projects and recent
 * activity. Contact details are never shown: an interview request goes to the
 * SkillDARA team, who arrange it. */
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  fetchStudent, requestInterview, setShortlisted, SessionEnded,
  type StudentDetail, type TalentCard,
} from "../../lib/hiringApi";
import { BandPill, MeterList, ScoreRing, TrendChart } from "./hireCharts";
import { Avatar } from "./Avatar";

const LEVELS: Record<string, string> = { beginner: "Beginner", medium: "Medium", hard: "Hard", professional: "Professional" };
const EXPERIENCE: Record<string, string> = { fresher: "Fresher", experienced: "Experienced" };

const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

export default function HireStudent({ id, onBack, onChange, onError, onToast }: {
  id: string; onBack: () => void; onChange: (patch: Partial<TalentCard>) => void;
  onError: (e: unknown) => void; onToast: (message: string) => void;
}) {
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let active = true;
    setStudent(null);
    setError("");
    fetchStudent(id)
      .then((s) => { if (active) { setStudent(s); document.title = `${s.name} · SkillDARA Hiring Partners`; } })
      .catch((e) => { if (!active) return; if (e instanceof SessionEnded) onError(e); else setError((e as Error).message); });
    return () => { active = false; document.title = "Hire job-ready talent | SkillDARA Hiring Partners"; };
  }, [id, onError]);

  const activity = useMemo(() => {
    if (!student) return [];
    return student.areas.flatMap((a) => a.recent.map((r) => ({ ...r, area: a.label })))
      .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  }, [student]);

  async function toggleShortlist() {
    if (!student) return;
    const on = !student.shortlisted;
    setStudent({ ...student, shortlisted: on });
    try {
      await setShortlisted(student.id, on);
      onChange({ shortlisted: on });
      onToast(on ? `${student.name} added to your shortlist` : `${student.name} removed from your shortlist`);
    } catch (e) {
      setStudent((s) => s && { ...s, shortlisted: !on });
      onError(e);
    }
  }

  if (error) {
    return (
      <main className="hx-app-main">
        <button type="button" className="hx-link-back" onClick={onBack}>← Back to talent pool</button>
        <div className="hx-empty"><div className="hx-empty-icon" aria-hidden="true">🔍</div><h3>Profile not available</h3><p>{error}</p></div>
      </main>
    );
  }

  if (!student) {
    return (
      <main className="hx-app-main">
        <button type="button" className="hx-link-back" onClick={onBack}>← Back to talent pool</button>
        <div className="hx-profile-ghost" aria-label="Loading profile"><span className="hx-spinner" /></div>
      </main>
    );
  }

  const assessed = student.areas.filter((a) => a.status === "assessed");
  const gaps = assessed.flatMap((a) => a.gaps.slice(0, 1).map((g) => ({ area: a.label, text: g }))).slice(0, 5);
  const projects = student.resume.projects;
  const certifications = student.resume.certifications;
  const achievements = student.resume.achievements;

  return (
    <main className="hx-app-main hx-profile">
      <button type="button" className="hx-link-back" onClick={onBack}>← Back to talent pool</button>

      <section className="hx-profile-hero">
        <div className="hx-profile-banner" aria-hidden="true" />
        <div className="hx-profile-body">
          <div className="hx-profile-id">
            <div className="hx-profile-avatar"><Avatar name={student.name} src={student.avatar} size={104} /></div>
            <div>
              <div className="hx-profile-badges">
                <BandPill band={student.band} label={student.band_label} />
                <span className="hx-verified"><span aria-hidden="true">🛡️</span>Verified by SkillDARA AI agents</span>
              </div>
              <h1>{student.name}</h1>
              <p className="hx-profile-role">{student.target_role || "Target role not set"}</p>
              <ul className="hx-profile-facts">
                {student.college && <li><span aria-hidden="true">🏛️</span>{student.college}</li>}
                {student.degree && <li><span aria-hidden="true">🎓</span>{student.degree}</li>}
                {(student.department || student.year) && <li><span aria-hidden="true">📚</span>{[student.department, student.year].filter(Boolean).join(" · ")}</li>}
                <li><span aria-hidden="true">💼</span>{EXPERIENCE[student.experience] ?? student.experience}</li>
              </ul>
            </div>
          </div>
          <div className="hx-profile-score">
            <ScoreRing score={student.score} size={148} stroke={12} />
            <div>
              <small>Job Readiness Score</small>
              <p>{student.assessed} of {student.total_areas} areas assessed<br />Updated {date(student.updated_at)}</p>
            </div>
          </div>
        </div>
        <div className="hx-profile-actions">
          <button type="button" className={`hx-btn ${student.shortlisted ? "hx-btn-soft" : "hx-btn-ghost"}`} onClick={() => void toggleShortlist()} aria-pressed={student.shortlisted}>
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill={student.shortlisted ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1z" /></svg>
            {student.shortlisted ? "Shortlisted" : "Add to shortlist"}
          </button>
          {student.interview_requested
            ? <span className="hx-btn hx-btn-done" role="status">✓ Interview requested — our team will be in touch</span>
            : <button type="button" className="hx-btn hx-btn-primary" onClick={() => setAsking(true)}>Request interview</button>}
        </div>
      </section>

      <section className="hx-profile-grid">
        <div className="hx-panel hx-span-7">
          <div className="hx-panel-head">
            <h2>Performance by area</h2>
            <p>Each area is scored 0–100 by a SkillDARA AI agent from the student's real practice and assessments.</p>
          </div>
          <MeterList rows={student.areas.map((a) => ({
            key: a.key, label: a.label, value: a.status === "assessed" ? a.score : null,
            note: a.level ? `${LEVELS[a.level] ?? a.level} level${a.levels_completed.length ? ` · ${a.levels_completed.length} completed` : ""}` : undefined,
          }))} />
        </div>

        <div className="hx-panel hx-span-5">
          <div className="hx-panel-head">
            <h2>Readiness over time</h2>
            <p>Every readiness check since the student set this target role.</p>
          </div>
          <TrendChart points={student.history} threshold={Math.round(student.min_readiness)} />
        </div>

        <div className="hx-panel hx-span-6">
          <div className="hx-panel-head"><h2>Strengths</h2><p>What the agents saw this student do well</p></div>
          {student.strengths.length
            ? <ul className="hx-list hx-list-good">{student.strengths.map((s) => <li key={s}><span aria-hidden="true">✓</span>{s}</li>)}</ul>
            : <p className="hx-dim">No strengths recorded yet.</p>}
        </div>

        <div className="hx-panel hx-span-6">
          <div className="hx-panel-head"><h2>Growing in</h2><p>Where the student is still improving</p></div>
          {gaps.length
            ? <ul className="hx-list hx-list-grow">{gaps.map((g) => <li key={g.area + g.text}><span aria-hidden="true">↗</span><div><b>{g.area}</b>{g.text}</div></li>)}</ul>
            : <p className="hx-dim">No open gaps recorded.</p>}
        </div>

        <div className="hx-panel hx-span-12">
          <div className="hx-panel-head"><h2>Skills</h2></div>
          {student.skills.length
            ? <div className="hx-skills hx-skills-lg">{student.skills.map((s) => <span key={s}>{s}</span>)}</div>
            : <p className="hx-dim">No skills listed yet.</p>}
        </div>

        {projects.length > 0 && (
          <div className="hx-panel hx-span-12">
            <div className="hx-panel-head"><h2>Projects</h2><p>Capstone and portfolio work reviewed on SkillDARA</p></div>
            <div className="hx-projects">
              {projects.map((p) => (
                <article key={p.title} className="hx-project">
                  <div className="hx-project-head"><b>{p.title}</b>{typeof p.score === "number" && <span className="hx-project-score">{Math.round(p.score)}/100</span>}</div>
                  {p.description && <p>{p.description}</p>}
                  {p.skills && p.skills.length > 0 && <div className="hx-skills">{p.skills.map((s) => <span key={s}>{s}</span>)}</div>}
                </article>
              ))}
            </div>
          </div>
        )}

        {(certifications.length > 0 || achievements.length > 0) && (
          <div className="hx-panel hx-span-12 hx-two-col">
            {certifications.length > 0 && (
              <div>
                <h2>Certifications</h2>
                <ul className="hx-certs">
                  {certifications.map((c) => (
                    <li key={c.name}><span className="hx-cert-icon" aria-hidden="true">🏅</span><div><b>{c.name}</b><small>{[c.issuer, c.date].filter(Boolean).join(" · ")}</small></div></li>
                  ))}
                </ul>
              </div>
            )}
            {achievements.length > 0 && (
              <div>
                <h2>Achievements</h2>
                <ul className="hx-certs">
                  {achievements.map((a) => (
                    <li key={a.title}><span className="hx-cert-icon" aria-hidden="true">⭐</span><div><b>{a.title}</b>{a.description && <small>{a.description}</small>}</div></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {activity.length > 0 && (
          <div className="hx-panel hx-span-12">
            <div className="hx-panel-head"><h2>Recent activity</h2><p>Latest assessments and practice across the agents</p></div>
            <table className="hx-table">
              <thead><tr><th>Date</th><th>Area</th><th>Activity</th><th className="hx-num">Score</th></tr></thead>
              <tbody>
                {activity.map((a, i) => (
                  <tr key={`${a.area}-${a.date}-${i}`}>
                    <td>{date(a.date) || a.date}</td>
                    <td>{a.area}</td>
                    <td>{a.title || a.status || "Practice"}{a.level ? <small className="hx-dim"> · {LEVELS[a.level] ?? a.level}</small> : null}</td>
                    <td className="hx-num">{typeof a.score === "number" ? Math.round(a.score) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="hx-privacy-note">
        <span aria-hidden="true">🔒</span> To protect students, contact details are shared through SkillDARA. Request an interview and our placement team will connect you.
      </p>

      {asking && (
        <InterviewModal student={student} onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            setStudent((s) => s && { ...s, interview_requested: true });
            onChange({ interview_requested: true });
            onToast("Interview requested. Our team will contact you shortly.");
          }}
          onError={onError} />
      )}
    </main>
  );
}

function InterviewModal({ student, onClose, onDone, onError }: {
  student: StudentDetail; onClose: () => void; onDone: () => void; onError: (e: unknown) => void;
}) {
  const [role, setRole] = useState(student.target_role);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestInterview(student.id, role, message);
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
      <form className="hx-modal" role="dialog" aria-modal="true" aria-labelledby="hx-iv-title" onSubmit={submit}>
        <div className="hx-modal-person">
          <Avatar name={student.name} src={student.avatar} size={48} />
          <div><h2 id="hx-iv-title">Request an interview</h2><p className="hx-dim">with {student.name} · readiness {Math.round(student.score)}</p></div>
        </div>
        <label className="hx-field"><span>Role you're interviewing for</span>
          <input value={role} onChange={(e) => setRole(e.target.value)} maxLength={200} placeholder="e.g. Frontend Developer" />
        </label>
        <label className="hx-field"><span>Message for our placement team</span>
          <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Preferred dates, interview format, salary range…" />
        </label>
        <p className="hx-fine">Our team will contact you and the student to arrange the interview.</p>
        {error && <p className="hx-alert hx-alert-error" role="alert">{error}</p>}
        <div className="hx-form-actions">
          <button type="button" className="hx-btn hx-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="hx-btn hx-btn-primary" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
        </div>
      </form>
    </div>
  );
}
