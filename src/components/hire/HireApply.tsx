/** "Begin collaboration": a company's request to hire through SkillDARA, in three
 * short steps. Submitting saves it and emails it to the SkillDARA team, who approve
 * it and send the partner portal login. */
import { useState, type KeyboardEvent } from "react";
import { submitPartnerRequest, type HiringConfig, type PartnerRequestInput } from "../../lib/hiringApi";

const INDUSTRIES = [
  "IT services", "Software product", "Fintech", "E-commerce", "Healthcare", "Education", "Manufacturing",
  "Consulting", "Telecom", "BFSI", "Startup", "Other",
];

const EMPTY: PartnerRequestInput = {
  company_name: "", website: "", industry: "", company_size: "", city: "",
  contact_name: "", designation: "", email: "", phone: "",
  roles: "", openings: null, skills: [], employment_types: ["full_time"], locations: "", message: "",
  agree: false, nickname: "",
};

const STEPS = [
  { title: "Company", text: "Who you are" },
  { title: "Contact", text: "Who we talk to" },
  { title: "Hiring needs", text: "Roles and skills" },
];

export default function HireApply({ config, onBack, onDone }: { config: HiringConfig; onBack: () => void; onDone: () => void }) {
  const [form, setForm] = useState<PartnerRequestInput>(EMPTY);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [skillDraft, setSkillDraft] = useState("");

  const set = <K extends keyof PartnerRequestInput>(key: K, value: PartnerRequestInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  function stepError(index: number): string {
    if (index === 0 && form.company_name.trim().length < 2) return "Enter your company's name.";
    if (index === 1) {
      if (form.contact_name.trim().length < 2) return "Enter the contact person's name.";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return "Enter a valid work email address.";
      if (form.phone.replace(/\D/g, "").length < 8) return "Enter a valid phone number.";
    }
    if (index === 2) {
      if (form.roles.trim().length < 2) return "Tell us which roles you are hiring for.";
      if (!form.agree) return "Please accept the partner terms to continue.";
    }
    return "";
  }

  function next() {
    const problem = stepError(step);
    setError(problem);
    if (!problem) { setStep((s) => s + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }
  }

  function addSkill(raw: string) {
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    setForm((f) => {
      const known = new Set(f.skills.map((s) => s.toLowerCase()));
      const merged = [...f.skills];
      for (const part of parts) if (!known.has(part.toLowerCase()) && merged.length < 20) { merged.push(part.slice(0, 60)); known.add(part.toLowerCase()); }
      return { ...f, skills: merged };
    });
    setSkillDraft("");
  }

  function onSkillKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addSkill(skillDraft); }
    else if (event.key === "Backspace" && !skillDraft && form.skills.length) set("skills", form.skills.slice(0, -1));
  }

  async function submit() {
    const problem = [0, 1, 2].map(stepError).find(Boolean) || "";
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError("");
    try {
      const skills = skillDraft.trim() ? [...form.skills, skillDraft.trim()] : form.skills;
      await submitPartnerRequest({ ...form, skills, email: form.email.trim() });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const toggleType = (key: string) =>
    set("employment_types", form.employment_types.includes(key) ? form.employment_types.filter((t) => t !== key) : [...form.employment_types, key]);

  return (
    <section className="hx-apply">
      <aside className="hx-apply-side">
        <button type="button" className="hx-link-back" onClick={onBack}>← Partner login</button>
        <h1>Begin collaboration</h1>
        <p>Hire students who have proven they're ready — every one with a Job Readiness Score of <b>{Math.round(config.min_readiness)}% or more</b>.</p>
        <ol className="hx-apply-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className={i === step ? "is-on" : i < step ? "is-done" : ""}>
              <span>{i < step ? "✓" : i + 1}</span>
              <div><b>{s.title}</b><small>{s.text}</small></div>
            </li>
          ))}
        </ol>
        <div className="hx-apply-note">
          <b>What happens next?</b>
          <p>Your request is emailed to our partnerships team. After approval we email your portal username and password.</p>
        </div>
      </aside>

      <div className="hx-apply-card">
        <div className="hx-progress" aria-hidden="true"><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
        <p className="hx-step-count">Step {step + 1} of {STEPS.length}</p>

        {step === 0 && (
          <div className="hx-form">
            <h2>Tell us about your company</h2>
            <label className="hx-field hx-span-2"><span>Company name <i>*</i></span>
              <input value={form.company_name} onChange={(e) => set("company_name", e.target.value)} placeholder="Acme Technologies Pvt. Ltd." autoComplete="organization" />
            </label>
            <label className="hx-field"><span>Website</span>
              <input value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="acme.com" autoComplete="url" />
            </label>
            <label className="hx-field"><span>Industry</span>
              <select value={form.industry} onChange={(e) => set("industry", e.target.value)}>
                <option value="">Choose one</option>
                {INDUSTRIES.map((i) => <option key={i}>{i}</option>)}
              </select>
            </label>
            <div className="hx-field hx-span-2"><span>Company size</span>
              <div className="hx-chips-select" role="radiogroup" aria-label="Company size">
                {config.company_sizes.map((size) => (
                  <button type="button" key={size} role="radio" aria-checked={form.company_size === size}
                    className={form.company_size === size ? "is-on" : ""} onClick={() => set("company_size", form.company_size === size ? "" : size)}>
                    {size} <small>employees</small>
                  </button>
                ))}
              </div>
            </div>
            <label className="hx-field hx-span-2"><span>Headquarters city</span>
              <input value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Chennai" autoComplete="address-level2" />
            </label>
          </div>
        )}

        {step === 1 && (
          <div className="hx-form">
            <h2>Who should we contact?</h2>
            <label className="hx-field"><span>Full name <i>*</i></span>
              <input value={form.contact_name} onChange={(e) => set("contact_name", e.target.value)} placeholder="Priya Raman" autoComplete="name" />
            </label>
            <label className="hx-field"><span>Designation</span>
              <input value={form.designation} onChange={(e) => set("designation", e.target.value)} placeholder="Talent Acquisition Lead" autoComplete="organization-title" />
            </label>
            <label className="hx-field"><span>Work email <i>*</i></span>
              <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="priya@acme.com" autoComplete="email" />
            </label>
            <label className="hx-field"><span>Phone <i>*</i></span>
              <input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+91 98765 43210" autoComplete="tel" />
            </label>
            <p className="hx-fine hx-span-2">We'll send your portal login to this email once your collaboration is approved.</p>
          </div>
        )}

        {step === 2 && (
          <div className="hx-form">
            <h2>What are you hiring for?</h2>
            <label className="hx-field hx-span-2"><span>Roles <i>*</i></span>
              <textarea rows={3} value={form.roles} onChange={(e) => set("roles", e.target.value)} placeholder="e.g. Frontend Developer, Data Analyst, QA Engineer" />
            </label>
            <label className="hx-field"><span>Number of openings</span>
              <input type="number" min={1} max={100000} value={form.openings ?? ""} placeholder="10"
                onChange={(e) => set("openings", e.target.value ? Math.max(1, Math.min(100000, Math.round(Number(e.target.value)))) : null)} />
            </label>
            <label className="hx-field"><span>Job locations</span>
              <input value={form.locations} onChange={(e) => set("locations", e.target.value)} placeholder="Chennai, Bengaluru, Remote" />
            </label>
            <div className="hx-field hx-span-2"><span>Employment type</span>
              <div className="hx-chips-select">
                {config.employment_types.map((t) => (
                  <button type="button" key={t.key} aria-pressed={form.employment_types.includes(t.key)}
                    className={form.employment_types.includes(t.key) ? "is-on" : ""} onClick={() => toggleType(t.key)}>
                    {form.employment_types.includes(t.key) && <span aria-hidden="true">✓ </span>}{t.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="hx-field hx-span-2"><span>Key skills</span>
              <div className="hx-taginput">
                {form.skills.map((s) => (
                  <span key={s} className="hx-tag">{s}<button type="button" aria-label={`Remove ${s}`} onClick={() => set("skills", form.skills.filter((x) => x !== s))}>×</button></span>
                ))}
                <input value={skillDraft} onChange={(e) => setSkillDraft(e.target.value)} onKeyDown={onSkillKey} onBlur={() => addSkill(skillDraft)}
                  placeholder={form.skills.length ? "Add another" : "React, SQL, Python… press Enter"} />
              </div>
            </label>
            <label className="hx-field hx-span-2"><span>Anything else we should know?</span>
              <textarea rows={3} value={form.message} onChange={(e) => set("message", e.target.value)} placeholder="Hiring timeline, interview process, salary range…" />
            </label>
            {/* Hidden from people; bots fill it in. */}
            <input className="hx-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.nickname} onChange={(e) => set("nickname", e.target.value)} />
            <label className="hx-check hx-span-2">
              <input type="checkbox" checked={form.agree} onChange={(e) => set("agree", e.target.checked)} />
              <span>I agree to the SkillDARA <a href="/terms" target="_blank" rel="noreferrer">Terms</a> and <a href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>, and to use student information only for hiring.</span>
            </label>
          </div>
        )}

        {error && <p className="hx-alert hx-alert-error" role="alert">{error}</p>}

        <div className="hx-form-actions">
          {step > 0 ? <button type="button" className="hx-btn hx-btn-ghost" onClick={() => { setError(""); setStep((s) => s - 1); }}>Back</button>
            : <button type="button" className="hx-btn hx-btn-ghost" onClick={onBack}>Cancel</button>}
          {step < STEPS.length - 1
            ? <button type="button" className="hx-btn hx-btn-primary" onClick={next}>Continue →</button>
            : <button type="button" className="hx-btn hx-btn-primary" disabled={busy} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit request"}</button>}
        </div>
      </div>
    </section>
  );
}
