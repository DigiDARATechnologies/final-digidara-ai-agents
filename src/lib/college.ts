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

/** From a college subdomain: Google sign-in starts on www, which hands the session back.
 * popup: it runs in a small window, so the college page itself never leaves its address. */
export const googleViaMainUrl = (slug: string, popup = false) =>
  `${MAIN_ORIGIN}/login?handoff=${encodeURIComponent(slug)}${popup ? "&popup=1" : ""}`;

const POPUP_KEY = "digidara_handoff_popup";
const GOOGLE_STARTED_KEY = "digidara_handoff_google_started";

/** On www, inside the sign-in window opened from a college page. */
export function rememberHandoffPopup(on: boolean): void {
  if (on) sessionStorage.setItem(POPUP_KEY, "1");
  else { sessionStorage.removeItem(POPUP_KEY); sessionStorage.removeItem(GOOGLE_STARTED_KEY); }
}
export const rememberedHandoffPopup = () => sessionStorage.getItem(POPUP_KEY) === "1";

/** The sign-in window starts Google by itself, once (not again if the learner cancels). */
export function startGoogleOnce(): boolean {
  if (!rememberedHandoffPopup() || sessionStorage.getItem(GOOGLE_STARTED_KEY)) return false;
  sessionStorage.setItem(GOOGLE_STARTED_KEY, "1");
  return true;
}

// The sign-in window cannot message the college page (Google's pages cut the
// link between the two windows), so it leaves the one-time hand-off code in a
// cookie every *.skilldara.com page can read: 60 seconds, for one college.
const HANDOFF_COOKIE = "skilldara_handoff";

export function leaveHandoffCookie(slug: string, code: string): void {
  document.cookie = `${HANDOFF_COOKIE}=${encodeURIComponent(`${slug}:${code}`)}; Domain=.${COLLEGE_BASE_DOMAIN}; Path=/; Max-Age=60; Secure; SameSite=Lax`;
}

/** The code left for this college, taken (the cookie is cleared); null if none. */
export function takeHandoffCookie(slug: string): string | null {
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${HANDOFF_COOKIE}=`));
  if (!raw) return null;
  const value = decodeURIComponent(raw.slice(HANDOFF_COOKIE.length + 1));
  const [forSlug, code] = [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)];
  if (forSlug !== slug || !code) return null;
  document.cookie = `${HANDOFF_COOKIE}=; Domain=.${COLLEGE_BASE_DOMAIN}; Path=/; Max-Age=0; Secure; SameSite=Lax`;
  return code;
}
