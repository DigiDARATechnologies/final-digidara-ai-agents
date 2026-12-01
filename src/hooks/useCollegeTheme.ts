import { useEffect } from "react";
import { isCollegeSubdomain } from "../lib/college";
import { collegeFont } from "../lib/collegeFonts";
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
    const vars: Record<string, string> = {
      "--accent1": color,
      "--accent2": `color-mix(in srgb, ${color} 70%, #000)`,
      "--accent3": `color-mix(in srgb, ${color} 75%, #fff)`,
      "--accent-soft": `color-mix(in srgb, ${color} 14%, transparent)`,
      "--canvas-accent-soft": `color-mix(in srgb, ${color} 20%, transparent)`,
      "--college-color": color,
    };
    Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
    return () => Object.keys(vars).forEach((k) => root.removeProperty(k));
  }, [color]);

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
