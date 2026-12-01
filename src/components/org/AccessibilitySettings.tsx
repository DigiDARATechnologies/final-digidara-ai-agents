import { useEffect, useRef, useState } from "react";
import {
  A11Y_PROFILES, COLOR_PRESETS, applyAccessibility, contrastRatio, forcedColors,
  type A11yColors, type A11yContrast, type A11yCustomColors, type Accessibility,
} from "../../lib/accessibility";
import "../../lib/accessibility.css";
import { fetchCollegeSettings, saveCollegeSettings } from "../../lib/orgApi";
import "./AccessibilitySettings.css";

type Tab = "layout" | "contrast" | "aids" | "profiles";
type Switch = "big_targets" | "highlight_links" | "highlight_titles" | "hide_images" | "dyslexia_font" | "reading_ruler";

const CONTRASTS: { id: A11yContrast; tag: string; title: string }[] = [
  { id: "invert", tag: "Inversion", title: "Invert colours" },
  { id: "grayscale", tag: "Desaturate", title: "Grayscale" },
  { id: "low_saturation", tag: "Soft light", title: "Low saturation" },
  { id: "high_saturation", tag: "Lively", title: "High saturation" },
  { id: "dark", tag: "Dark scheme", title: "Dark contrast" },
  { id: "white", tag: "Pure white", title: "White contrast" },
];

const AIDS: { id: Exclude<Switch, "big_targets">; title: string; text: string }[] = [
  { id: "highlight_links", title: "Highlight interaction targets", text: "Dashed orange outlines on links, buttons and fields." },
  { id: "highlight_titles", title: "Highlight titles", text: "A thick left border on every main heading." },
  { id: "hide_images", title: "Hide images", text: "Hides pictures and illustrations to reduce clutter." },
  { id: "dyslexia_font", title: "Dyslexia-friendly typography", text: "Switches every text to the OpenDyslexic font." },
  { id: "reading_ruler", title: "Reading focus ruler", text: "A see-through band that follows the mouse so no line is skipped." },
];

const DEFAULT_CUSTOM: A11yCustomColors = { text: "#ffffff", background: "#14213d", accent: "#fca311" };

function Options<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { id: T; label: string }[]; onChange: (value: T) => void;
}) {
  return (
    <div className="a11y-group">
      <h4>{label}</h4>
      <div className="a11y-options" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? "on" : ""}
            onClick={() => onChange(o.id)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ title, text, on, onChange }: { title: string; text: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="a11y-toggle">
      <span><b>{title}</b><small>{text}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

/** The college's accessibility settings (Organization page, owner and admins):
 * applied to everyone on its own subdomain, never elsewhere. */
export default function AccessibilitySettings({ orgId, onToast }: { orgId: string; onToast: (message: string) => void }) {
  const [settings, setSettings] = useState<Accessibility | null>(null);
  const [saved, setSaved] = useState<Accessibility>({});
  const [hasAddress, setHasAddress] = useState(true);
  const [tab, setTab] = useState<Tab>("layout");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const preview = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchCollegeSettings(orgId).then((s) => {
      setSettings(s.accessibility ?? {});
      setSaved(s.accessibility ?? {});
      setHasAddress(Boolean(s.slug));
    }).catch((e: Error) => setError(e.message));
  }, [orgId]);

  useEffect(() => {
    if (!preview.current || !settings) return undefined;
    return applyAccessibility(preview.current, settings);
  }, [settings]);

  if (!settings) return error ? <p className="form-error" role="alert">{error}</p> : <div className="org-skeleton" />;

  const set = (patch: Accessibility) => setSettings({ ...settings, ...patch });
  const colors = settings.colors ?? "standard";
  const custom = settings.custom_colors ?? DEFAULT_CUSTOM;
  const shown = forcedColors(settings);
  const ratio = contrastRatio(custom.text, custom.background);
  const changed = JSON.stringify(settings) !== JSON.stringify(saved);

  async function save(next: Accessibility = settings ?? {}) {
    setBusy(true);
    setError("");
    try {
      const result = await saveCollegeSettings(orgId, { accessibility: next });
      setSettings(result.accessibility ?? {});
      setSaved(result.accessibility ?? {});
      onToast("Accessibility settings saved. They apply on your college's own address.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="a11y-settings">
      <section className="org-card">
        <div className="org-card-head">
          <h3>Accessibility for your students</h3>
          <div className="org-actions">
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setSettings({})}>Reset to default</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !changed} onClick={() => void save()}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
        <p className="rd-muted">These settings apply to everyone who opens your college's own address: the login page and the whole app.
          They do not change www.skilldara.com.{!hasAddress && " Set your address in the College page tab first."}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>

      <div className="a11y-layout">
        <section className="org-card a11y-panel">
          <div className="a11y-tabs" role="tablist" aria-label="Accessibility sections">
            {(["layout", "contrast", "aids", "profiles"] as Tab[]).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
                {{ layout: "Layout", contrast: "Contrast", aids: "Aids", profiles: "Profiles" }[t]}
              </button>
            ))}
          </div>

          {tab === "layout" && (
            <>
              <Options label="Content scale / text size" value={settings.scale ?? "1"} onChange={(scale) => set({ scale })}
                options={[{ id: "1", label: "1x" }, { id: "1.5", label: "1.5x" }, { id: "2", label: "2x" }, { id: "2.5", label: "2.5x" }]} />
              <Options label="Line height (row spacing)" value={settings.line_height ?? "normal"} onChange={(line_height) => set({ line_height })}
                options={[{ id: "normal", label: "Normal" }, { id: "spacious", label: "Spacious" }, { id: "double", label: "Double" }]} />
              <Options label="Letter spacing" value={settings.letter_spacing ?? "normal"} onChange={(letter_spacing) => set({ letter_spacing })}
                options={[{ id: "normal", label: "Normal" }, { id: "wide", label: "Wide" }, { id: "extra_wide", label: "Extra wide" }]} />
              <Toggle title="Enlarge button targets" text="Buttons, links and fields at least 56px tall." on={Boolean(settings.big_targets)}
                onChange={(big_targets) => set({ big_targets })} />
            </>
          )}

          {tab === "contrast" && (
            <>
              <div className="a11y-group">
                <h4>Contrast and colour filters</h4>
                <div className="a11y-cards">
                  {CONTRASTS.map((c) => {
                    const on = (settings.contrast ?? "none") === c.id;
                    return (
                      <button key={c.id} type="button" aria-pressed={on} className={on ? "on" : ""}
                        onClick={() => set({ contrast: on ? "none" : c.id })}>
                        <small>{c.tag}</small><b>{c.title}</b>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="a11y-group">
                <h4>Text colour combinations</h4>
                <div className="a11y-swatches">
                  {COLOR_PRESETS.map((p) => (
                    <button key={p.id} type="button" aria-pressed={colors === p.id} className={colors === p.id ? "on" : ""}
                      onClick={() => set({ colors: p.id as A11yColors })}>
                      <span>{p.label}</span>
                      {p.colors && <span className="a11y-dots"><i style={{ background: p.colors.background }} /><i style={{ background: p.colors.text }} /></span>}
                    </button>
                  ))}
                  <button type="button" aria-pressed={colors === "custom"} className={colors === "custom" ? "on" : ""}
                    onClick={() => set({ colors: "custom", custom_colors: custom })}>
                    <span>Your own combination</span>
                    <span className="a11y-dots"><i style={{ background: custom.background }} /><i style={{ background: custom.text }} /><i style={{ background: custom.accent }} /></span>
                  </button>
                </div>
                {colors === "custom" && (
                  <div className="a11y-custom">
                    {(["text", "background", "accent"] as const).map((key) => (
                      <label key={key} className="field">
                        <span>{{ text: "Text", background: "Background", accent: "Links and buttons" }[key]}</span>
                        <span className="a11y-color-input">
                          <input type="color" value={custom[key]} aria-label={`${key} colour`}
                            onChange={(e) => set({ colors: "custom", custom_colors: { ...custom, [key]: e.target.value } })} />
                          <code>{custom[key]}</code>
                        </span>
                      </label>
                    ))}
                    <p className={ratio >= 4.5 ? "a11y-ratio ok" : "a11y-ratio low"}>
                      Text contrast {ratio}:1 {ratio >= 7 ? "· excellent (WCAG AAA)" : ratio >= 4.5 ? "· good (WCAG AA)" : "· too low: pick colours further apart (at least 4.5:1)"}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "aids" && (
            <>
              <Options label="Mouse cursor" value={settings.cursor ?? "default"} onChange={(cursor) => set({ cursor })}
                options={[{ id: "default", label: "Default" }, { id: "large", label: "Large" }, { id: "huge", label: "Huge" }]} />
              {AIDS.map((a) => (
                <Toggle key={a.id} title={a.title} text={a.text} on={Boolean(settings[a.id])} onChange={(on) => set({ [a.id]: on })} />
              ))}
            </>
          )}

          {tab === "profiles" && (
            <div className="a11y-profiles">
              <p className="rd-muted">A profile replaces the current settings. You can still adjust them before you save.</p>
              {A11Y_PROFILES.map((p) => (
                <button key={p.id} type="button" onClick={() => { setSettings({ ...p.settings }); onToast(`${p.title} applied to the preview. Save to use it.`); }}>
                  <small>{p.tag}</small><b>{p.title}</b><span>{p.text}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="org-card a11y-preview-card">
          <h4>Preview</h4>
          <div className="a11y-preview-frame">
            <div ref={preview} className="a11y-preview" data-testid="a11y-preview"
              style={shown ? undefined : { background: "var(--surf-1)" }}>
              <h3>Practice for your placement</h3>
              <p>Students see the app like this on your college's address. Line height, letter spacing, colours and fonts follow your settings.</p>
              <p><a href="#preview" onClick={(e) => e.preventDefault()}>A link students can open</a></p>
              <div className="org-actions">
                <button type="button" className="btn btn-primary btn-sm">Start practice</button>
                <button type="button" className="btn btn-outline btn-sm">Later</button>
              </div>
              <label className="field"><span>A form field</span><input placeholder="Type here" readOnly /></label>
            </div>
          </div>
          {settings.reading_ruler && <p className="rd-muted">The reading ruler shows on the college's address, following the mouse.</p>}
        </section>
      </div>
    </div>
  );
}
