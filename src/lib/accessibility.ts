/** A college's accessibility settings (organizations/branding.py A11Y_*): set by
 * its admin on the Organization page, applied on the college subdomain only
 * (useCollegeTheme), and to the preview on the settings page. */

export type A11yScale = "1" | "1.5" | "2" | "2.5";
export type A11yLineHeight = "normal" | "spacious" | "double";
export type A11yLetterSpacing = "normal" | "wide" | "extra_wide";
export type A11yContrast = "none" | "invert" | "grayscale" | "low_saturation" | "high_saturation" | "dark" | "white";
export type A11yColors = "standard" | "yellow_on_black" | "black_on_yellow" | "cyan_on_dark" | "blue_on_white" | "custom";
export type A11yCursor = "default" | "large" | "huge";
export interface A11yCustomColors { text: string; background: string; accent: string }

export interface Accessibility {
  scale?: A11yScale;
  line_height?: A11yLineHeight;
  letter_spacing?: A11yLetterSpacing;
  contrast?: A11yContrast;
  colors?: A11yColors;
  custom_colors?: A11yCustomColors;
  cursor?: A11yCursor;
  big_targets?: boolean;
  highlight_links?: boolean;
  highlight_titles?: boolean;
  hide_images?: boolean;
  dyslexia_font?: boolean;
  reading_ruler?: boolean;
}

/** Text, background and accent (links, buttons, focus) for each colour preset. */
export const COLOR_PRESETS: { id: Exclude<A11yColors, "custom">; label: string; colors: A11yCustomColors | null }[] = [
  { id: "standard", label: "Standard (the college's own colours)", colors: null },
  { id: "yellow_on_black", label: "Yellow text on black", colors: { text: "#ffd60a", background: "#000000", accent: "#ffd60a" } },
  { id: "black_on_yellow", label: "Black text on yellow", colors: { text: "#000000", background: "#ffd60a", accent: "#000000" } },
  { id: "cyan_on_dark", label: "Cyan on dark", colors: { text: "#22d3ee", background: "#0b0f14", accent: "#22d3ee" } },
  { id: "blue_on_white", label: "Royal blue on white", colors: { text: "#1e3a8a", background: "#ffffff", accent: "#1d4ed8" } },
];

/** Dark and white contrast are colour schemes, not filters. */
const CONTRAST_COLORS: Partial<Record<A11yContrast, A11yCustomColors>> = {
  dark: { text: "#ffffff", background: "#000000", accent: "#60a5fa" },
  white: { text: "#000000", background: "#ffffff", accent: "#1d4ed8" },
};

const FILTERS: Partial<Record<A11yContrast, string>> = {
  invert: "invert(1) hue-rotate(180deg)",
  grayscale: "grayscale(1)",
  low_saturation: "saturate(0.5)",
  high_saturation: "saturate(1.8)",
};

/** The colours the page is forced to, or null for the college's own look. */
export function forcedColors(settings: Accessibility): A11yCustomColors | null {
  if (settings.colors === "custom" && settings.custom_colors) return settings.custom_colors;
  const preset = COLOR_PRESETS.find((p) => p.id === settings.colors)?.colors;
  return preset ?? CONTRAST_COLORS[settings.contrast ?? "none"] ?? null;
}

/** WCAG contrast ratio of two #RRGGBB colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!m) return 0;
    const [r, g, bl] = m.slice(1).map((h) => {
      const c = parseInt(h, 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 10) / 10;
}

/** Ready-made combinations (the Profiles tab). Each replaces the whole setting. */
export const A11Y_PROFILES: { id: string; tag: string; title: string; text: string; settings: Accessibility }[] = [
  { id: "visual", tag: "Visual impairment", title: "High contrast & scaling",
    text: "Yellow text on black, everything at 150%, a large cursor and outlined links and buttons.",
    settings: { colors: "yellow_on_black", scale: "1.5", cursor: "large", highlight_links: true } },
  { id: "dyslexia", tag: "Reading helper", title: "ADHD & dyslexia relief",
    text: "A dyslexia-friendly font with roomy line height and wide letter spacing.",
    settings: { dyslexia_font: true, line_height: "spacious", letter_spacing: "wide" } },
  { id: "motor", tag: "Motor support", title: "Physical & precision assistance",
    text: "Buttons and links at least 56px tall, and a huge cursor.",
    settings: { big_targets: true, cursor: "huge" } },
  { id: "focus", tag: "Focus support", title: "ADHD focus companion",
    text: "A reading ruler that follows the mouse so no line is skipped, and highlighted headings.",
    settings: { reading_ruler: true, highlight_titles: true } },
];

const CLASS_PREFIX = "a11y-";

function cursorUrl(size: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">`
    + `<path d="M3 2l7.5 19 2.6-7.6L21 11z" fill="#000" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 2 2, auto`;
}

/** The classes and CSS variables for these settings (accessibility.css reads them). */
export function accessibilityStyle(settings: Accessibility | null | undefined): { classes: string[]; vars: Record<string, string> } {
  const s = settings ?? {};
  const classes: string[] = [];
  const vars: Record<string, string> = {};
  if (s.scale && s.scale !== "1") { classes.push("zoom"); vars["--a11y-zoom"] = s.scale; }
  if (s.line_height && s.line_height !== "normal") { classes.push("lh"); vars["--a11y-line-height"] = s.line_height === "double" ? "2.2" : "1.8"; }
  if (s.letter_spacing && s.letter_spacing !== "normal") {
    classes.push("ls");
    vars["--a11y-letter-spacing"] = s.letter_spacing === "extra_wide" ? "0.16em" : "0.07em";
    vars["--a11y-word-spacing"] = s.letter_spacing === "extra_wide" ? "0.3em" : "0.14em";
  }
  const filter = FILTERS[s.contrast ?? "none"];
  if (filter) { classes.push("filter"); vars["--a11y-filter"] = filter; }
  const colors = forcedColors(s);
  if (colors) {
    classes.push("colors");
    vars["--a11y-text"] = colors.text;
    vars["--a11y-bg"] = colors.background;
    vars["--a11y-accent"] = colors.accent;
  }
  if (s.cursor && s.cursor !== "default") { classes.push("cursor"); vars["--a11y-cursor"] = cursorUrl(s.cursor === "huge" ? 64 : 40); }
  if (s.big_targets) classes.push("targets");
  if (s.highlight_links) classes.push("links");
  if (s.highlight_titles) classes.push("titles");
  if (s.hide_images) classes.push("no-images");
  if (s.dyslexia_font) classes.push("dyslexia");
  return { classes: classes.map((c) => CLASS_PREFIX + c), vars };
}

let fontLoaded = false;

/** Applies the settings to an element (the page's <html>, or a preview box);
 * returns a function that takes them off again. */
export function applyAccessibility(target: HTMLElement, settings: Accessibility | null | undefined): () => void {
  const { classes, vars } = accessibilityStyle(settings);
  if (settings?.dyslexia_font && !fontLoaded) {
    fontLoaded = true;
    void Promise.all([import("@fontsource/opendyslexic/400.css"), import("@fontsource/opendyslexic/700.css")]).catch(() => { fontLoaded = false; });
  }
  target.classList.add(...classes);
  Object.entries(vars).forEach(([k, v]) => target.style.setProperty(k, v));
  return () => {
    target.classList.remove(...classes);
    Object.keys(vars).forEach((k) => target.style.removeProperty(k));
  };
}

/** The reading ruler: a band that follows the mouse across the whole page. */
export function startReadingRuler(): () => void {
  const ruler = document.createElement("div");
  ruler.className = "a11y-ruler";
  ruler.setAttribute("aria-hidden", "true");
  document.body.appendChild(ruler);
  let frame = 0;
  const move = (event: MouseEvent) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      // With the content scale on, the page is zoomed: the mouse is in screen
      // pixels but the ruler moves in zoomed ones, so it would drift away from
      // the cursor. Its measured height against its CSS height gives the zoom.
      const zoom = ruler.offsetHeight ? ruler.getBoundingClientRect().height / ruler.offsetHeight : 1;
      ruler.style.transform = `translateY(${event.clientY / (zoom || 1) - ruler.offsetHeight / 2}px)`;
      ruler.style.opacity = "1";
    });
  };
  window.addEventListener("mousemove", move, { passive: true });
  return () => { cancelAnimationFrame(frame); window.removeEventListener("mousemove", move); ruler.remove(); };
}
