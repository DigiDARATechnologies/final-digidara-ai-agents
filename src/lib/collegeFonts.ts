/** The fonts a college can choose for its page (organizations/branding.py FONTS).
 * Each is served from our own site (the CSP allows only our own fonts) and is
 * loaded only when a college's page uses it. */
export interface CollegeFont { id: string; label: string; stack: string; load: () => Promise<unknown> }

export const COLLEGE_FONTS: CollegeFont[] = [
  { id: "jakarta", label: "Plus Jakarta Sans (SkillDARA's own)", stack: "'Plus Jakarta Sans Variable','Plus Jakarta Sans',sans-serif", load: () => Promise.resolve() },
  { id: "inter", label: "Inter", stack: "'Inter Variable','Inter',sans-serif", load: () => Promise.resolve() },
  { id: "poppins", label: "Poppins", stack: "'Poppins',sans-serif",
    load: () => Promise.all([import("@fontsource/poppins/400.css"), import("@fontsource/poppins/600.css"), import("@fontsource/poppins/800.css")]) },
  { id: "roboto", label: "Roboto", stack: "'Roboto Variable','Roboto',sans-serif", load: () => import("@fontsource-variable/roboto/index.css") },
  { id: "montserrat", label: "Montserrat", stack: "'Montserrat Variable','Montserrat',sans-serif", load: () => import("@fontsource-variable/montserrat/index.css") },
  { id: "open-sans", label: "Open Sans", stack: "'Open Sans Variable','Open Sans',sans-serif", load: () => import("@fontsource-variable/open-sans/index.css") },
  { id: "lora", label: "Lora (serif)", stack: "'Lora Variable','Lora',Georgia,serif", load: () => import("@fontsource-variable/lora/index.css") },
];

/** The chosen font, loaded; null for SkillDARA's own (or an unknown id). */
export function collegeFont(id: string | null | undefined): CollegeFont | null {
  const font = COLLEGE_FONTS.find((f) => f.id === id && f.id !== "jakarta") ?? null;
  if (font) void font.load().catch(() => undefined);
  return font;
}

/** Text that reads on the colour: white on dark colours, near-black on light ones. */
export function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#fff";
  const [r, g, b] = m.slice(1).map((h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#14142b" : "#fff";
}
