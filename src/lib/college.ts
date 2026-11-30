/** A college's own address: <slug>.skilldara.com, or skilldara.com/c/<slug>
 * (works before the wildcard DNS and certificate are in place). */

import { COLLEGE_BASE_DOMAIN, MAIN_ORIGIN } from "./collegeEnv";

export { COLLEGE_BASE_DOMAIN, MAIN_ORIGIN };
const NOT_COLLEGES = new Set(["www", "staging", "api", "app", "admin"]);
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const PENDING_KEY = "skilldara_college";
const HANDOFF_KEY = "skilldara_handoff_to";

/** "abc-college" on abc-college.skilldara.com; null on www or anywhere else. */
export function collegeSlugFromHost(hostname: string = window.location.hostname): string | null {
  const host = hostname.toLowerCase();
  const suffix = `.${COLLEGE_BASE_DOMAIN}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return SLUG.test(label) && !NOT_COLLEGES.has(label) ? label : null;
}

/** "abc-college" on /c/abc-college. */
export function collegeSlugFromPath(pathname: string = window.location.pathname): string | null {
  const match = /^\/c\/([a-z0-9-]{3,40})\/?$/i.exec(pathname);
  return match && SLUG.test(match[1].toLowerCase()) ? match[1].toLowerCase() : null;
}

export function isCollegeSubdomain(): boolean {
  return collegeSlugFromHost() !== null;
}

export const collegeAddress = (slug: string) => `https://${slug}.${COLLEGE_BASE_DOMAIN}`;

/** The college whose page the learner came in through, kept across sign-in. */
export function rememberCollege(slug: string | null): void {
  if (slug) sessionStorage.setItem(PENDING_KEY, slug);
  else sessionStorage.removeItem(PENDING_KEY);
}
export const rememberedCollege = () => sessionStorage.getItem(PENDING_KEY);

/** On www: after signing in, send the session to this college's subdomain. */
export function rememberHandoff(slug: string | null): void {
  if (slug) sessionStorage.setItem(HANDOFF_KEY, slug);
  else sessionStorage.removeItem(HANDOFF_KEY);
}
export const rememberedHandoff = () => sessionStorage.getItem(HANDOFF_KEY);

/** From a college subdomain: Google sign-in starts on www, which hands the session back. */
export const googleViaMainUrl = (slug: string) => `${MAIN_ORIGIN}/login?handoff=${encodeURIComponent(slug)}`;
