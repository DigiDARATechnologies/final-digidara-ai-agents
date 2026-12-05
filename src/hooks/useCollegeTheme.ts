import { useEffect } from "react";
import { isCollegeSubdomain } from "../lib/college";
import { applyAccessibility, startReadingRuler } from "../lib/accessibility";
import "../lib/accessibility.css";
import { collegeFont, readableOnDark, readableOnWhite } from "../lib/collegeFonts";
import { collegeLogoUrl, type CollegePage } from "../lib/orgApi";

/** On a college's own subdomain only: the app takes the college's colour and
 * font (what its admins set in College page). Elsewhere, SkillDARA's own look.
 * Returns the logo and name for the sidebar, or null. */
export function useCollegeTheme(college: CollegePage | null): { name: string; logoUrl: string | null } | null {
  const branded = Boolean(college) && isCollegeSubdomain();
  const color = branded ? college?.brand_color ?? null : null;
  const fontId = branded ? college?.font_family ?? null : null;

  useEffect(() => {
    if (!color) return;
    const root = document.documentElement.style;
    // Text, links and headings use a readable version of a very light colour.
    const text = readableOnWhite(color);
    const vars: Record<string, string> = {
      "--accent1": text,
      "--accent2": `color-mix(in srgb, ${text} 70%, #000)`,
      "--accent3": `color-mix(in srgb, ${color} 75%, #fff)`,
      "--accent-soft": `color-mix(in srgb, ${color} 14%, transparent)`,
      "--canvas-accent-soft": `color-mix(in srgb, ${color} 20%, transparent)`,
      "--college-color": color,
      "--college-on-dark": readableOnDark(color),
    };
    Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
    return () => Object.keys(vars).forEach((k) => root.removeProperty(k));
  }, [color]);

  // The college's accessibility settings, for everyone on its address.
  const a11y = branded ? college?.accessibility ?? null : null;
  const a11yKey = JSON.stringify(a11y ?? {});
  useEffect(() => {
    if (!a11y) return undefined;
    const undo = applyAccessibility(document.documentElement, a11y);
    const stopRuler = a11y.reading_ruler ? startReadingRuler() : () => undefined;
    return () => { undo(); stopRuler(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a11yKey]);

  useEffect(() => {
    const font = collegeFont(fontId);
    if (!font) return;
    document.body.style.fontFamily = font.stack;
    return () => { document.body.style.fontFamily = ""; };
  }, [fontId]);

  useEffect(() => {
    if (!branded || !college) return;
    const before = document.title;
    document.title = `${college.name} · SkillDARA`;
    return () => { document.title = before; };
  }, [branded, college]);

  if (!branded || !college) return null;
  return { name: college.name, logoUrl: college.has_logo ? collegeLogoUrl(college.slug) : null };
}
