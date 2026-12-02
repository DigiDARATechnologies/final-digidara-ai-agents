import { useEffect, useState, type FormEvent } from "react";
import { collegeAddress, COLLEGE_BASE_DOMAIN } from "../../lib/college";
import { COLLEGE_FONTS, readableOnWhite } from "../../lib/collegeFonts";
import { collegeLogoUrl, fetchCollegeSettings, saveCollegeSettings, type CollegeSettings as Settings } from "../../lib/orgApi";

const MAX_LOGO_BYTES = 200_000;

function readLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { reject(new Error("Choose a PNG, JPEG or WebP picture.")); return; }
    if (file.size > MAX_LOGO_BYTES) { reject(new Error("The logo must be under 200 KB.")); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That picture could not be read."));
    reader.readAsDataURL(file);
  });
}

/** The college dashboard's "College page" tab (owner and admins): its own
 * address and login page, one-click joining by email domain, and which
 * agents its students may use. */
export default function CollegeSettings({ orgId, onToast }: { orgId: string; onToast: (message: string) => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [form, setForm] = useState({ slug: "", brand_color: "#365f91", font_family: "jakarta", welcome_text: "", domains: "" });
  const [agents, setAgents] = useState<string[]>([]);
  const [logo, setLogo] = useState<string | undefined>(undefined);   // undefined: unchanged, "": remove
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [logoVersion, setLogoVersion] = useState(0);

  function apply(next: Settings) {
    setSettings(next);
    setForm({ slug: next.slug ?? "", brand_color: next.brand_color ?? "#365f91", font_family: next.font_family ?? "jakarta", welcome_text: next.welcome_text ?? "",
      domains: next.email_domains.join(", ") });
    setAgents(next.enabled_agents ?? next.all_agents.map((a) => a.id));
    setLogo(undefined);
  }

  useEffect(() => {
    fetchCollegeSettings(orgId).then(apply).catch((e: Error) => setError(e.message));
  }, [orgId]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (agents.length === 0) { setError("Leave at least one agent on."); return; }
    setBusy(true);
    setError("");
    try {
      const next = await saveCollegeSettings(orgId, {
        slug: form.slug.trim().toLowerCase() || null, brand_color: form.brand_color,
        font_family: form.font_family === "jakarta" ? null : form.font_family, welcome_text: form.welcome_text,
        email_domains: form.domains.split(/[\s,]+/).map((d) => d.trim()).filter(Boolean), enabled_agents: agents,
        ...(logo !== undefined ? { logo } : {}),
      });
      apply(next);
      setLogoVersion((v) => v + 1);
      onToast("College page saved.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  /** Back to SkillDARA's own look: no colour, the default font, no welcome
   * line, every agent on. The address, logo and email domains stay. */
  async function resetLook() {
    if (!settings) return;
    if (!window.confirm("Reset the colour, font and welcome line to SkillDARA's defaults and turn every agent back on? "
      + "Your address, logo and email domains stay as they are.")) return;
    setBusy(true);
    setError("");
    try {
      const next = await saveCollegeSettings(orgId, {
        brand_color: null, font_family: null, welcome_text: "", enabled_agents: settings.all_agents.map((a) => a.id),
      });
      apply(next);
      onToast("College page reset to the defaults.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function chooseLogo(file: File | undefined) {
    if (!file) return;
    try { setLogo(await readLogo(file)); setError(""); } catch (e) { setError((e as Error).message); }
  }

  if (!settings) return error ? <p className="form-error" role="alert">{error}</p> : <div className="org-skeleton" />;
  const savedSlug = settings.slug;
  const logoPreview = logo !== undefined ? logo : settings.has_logo && savedSlug ? `${collegeLogoUrl(savedSlug)}?v=${logoVersion}` : "";

  return (
    <form className="org-grid-2" onSubmit={(e) => void save(e)}>
      <section className="org-card">
        <h3>Your college's own page</h3>
        <label className="field"><span>Address</span>
          <div className="org-slug-field">
            <input value={form.slug} maxLength={40} placeholder="abc-college"
              onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
            <span className="rd-muted">.{COLLEGE_BASE_DOMAIN}</span>
          </div>
        </label>
        {savedSlug && (
          <p className="rd-muted">Students sign in at <a href={collegeAddress(savedSlug)} target="_blank" rel="noreferrer">{collegeAddress(savedSlug)}</a>
            {" "}or <a href={`/c/${savedSlug}`} target="_blank" rel="noreferrer">{`www.${COLLEGE_BASE_DOMAIN}/c/${savedSlug}`}</a>.</p>
        )}
        <label className="field"><span>Main colour</span>
          <input type="color" value={form.brand_color} onChange={(e) => setForm({ ...form, brand_color: e.target.value })} />
        </label>
        {readableOnWhite(form.brand_color) !== form.brand_color.toLowerCase() && (
          <p className="rd-muted">This colour is very light. Buttons keep it, but text and links use a darker shade
            <span className="org-color-chip" style={{ background: readableOnWhite(form.brand_color) }} /> so they stay readable.</p>
        )}
        <label className="field"><span>Font <small>(your login page)</small></span>
          <select value={form.font_family} onChange={(e) => setForm({ ...form, font_family: e.target.value })}>
            {COLLEGE_FONTS.map((f) => <option key={f.id} value={f.id} style={{ fontFamily: f.stack }}>{f.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Welcome line <small>(shown on your login page)</small></span>
          <input value={form.welcome_text} maxLength={200} placeholder="Welcome, ABC College students!"
            onChange={(e) => setForm({ ...form, welcome_text: e.target.value })} />
        </label>
        <div className="field"><span>Logo <small>(PNG, JPEG or WebP, under 200 KB)</small></span>
          {logoPreview && <img className="org-logo-preview" src={logoPreview} alt="College logo" />}
          <div className="org-actions">
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose logo"
              onChange={(e) => void chooseLogo(e.target.files?.[0])} />
            {logoPreview && <button type="button" className="link-btn" onClick={() => setLogo("")}>Remove logo</button>}
          </div>
        </div>
      </section>
      <section className="org-card">
        <h3>Joining with the college email</h3>
        <label className="field"><span>Your college's email domains <small>(comma separated)</small></span>
          <input value={form.domains} placeholder="abccollege.edu.in" onChange={(e) => setForm({ ...form, domains: e.target.value })} />
        </label>
        <p className="rd-muted">A student whose verified email is on one of these <b>and</b> on one of your staff's student lists joins
          in one click on your page, without a code. An email your staff did not add cannot join. They still choose to join on a screen that says what you will see. Public addresses (Gmail and the like) cannot be used.</p>
        <h3>Agents your students can use</h3>
        <div className="org-agent-switches">
          {settings.all_agents.map((agent) => (
            <label key={agent.id} className="org-check">
              <input type="checkbox" checked={agents.includes(agent.id)}
                onChange={(e) => setAgents(e.target.checked ? [...agents, agent.id] : agents.filter((id) => id !== agent.id))} />
              {agent.name}
            </label>
          ))}
        </div>
        <p className="rd-muted">Turned-off agents are hidden from your students and refused if opened. Staff and admins still see them.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="org-actions">
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void resetLook()}>Reset to default</button>
        </div>
      </section>
    </form>
  );
}
