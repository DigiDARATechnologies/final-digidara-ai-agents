import { useEffect, useState } from "react";
import { createHandoff, redeemHandoff, type TokenResponse } from "../lib/authApi";
import {
  collegeAddress, collegeSlugFromHost, collegeSlugFromPath, rememberCollege, rememberHandoff, rememberedCollege, rememberedHandoff,
} from "../lib/college";
import { fetchCollegeOffer, fetchCollegePage, type CollegeOffer, type CollegePage } from "../lib/orgApi";
import { sessionToken } from "../lib/session";

// The college subdomain's /login page (served by the app: nginx sends /auth/* to the API).
const HANDOFF_PATH = "/login";
const HANDOFF_PARAM = "handoff_code";

/** Read once, before anything rewrites the address: the college whose page
 * this is (subdomain or /c/<slug>), a hand-off code arriving on a college
 * subdomain, and on www a request to hand a sign-in back to a college. */
function readAddress() {
  const params = new URLSearchParams(window.location.search);
  const hostSlug = collegeSlugFromHost();
  const slug = hostSlug || collegeSlugFromPath();
  if (slug) rememberCollege(slug);
  const handoffCode = hostSlug && /^\/login\/?$/.test(window.location.pathname) ? params.get(HANDOFF_PARAM) : null;
  if (handoffCode || collegeSlugFromPath()) window.history.replaceState({}, "", "/");
  const handoffTo = !hostSlug && window.location.pathname === "/login" ? params.get("handoff") : null;
  if (handoffTo && /^[a-z0-9-]{3,40}$/.test(handoffTo)) rememberHandoff(handoffTo);
  return { slug: slug || rememberedCollege(), handoffCode };
}

/**
 * A college's own address, for App:
 * - `college`: its login page (logo, colour, welcome line), shown to signed-out visitors;
 * - a hand-off code on the college subdomain becomes a session (`onSession`);
 * - on www, a signed-in account asked to go back to a college is sent there with a fresh code;
 * - `offer`: once signed in on a college's page, how they can join it (prompted, never automatic).
 */
export function useCollege(signedIn: boolean, onSession: (result: TokenResponse) => void, onToast: (message: string) => void) {
  const [address] = useState(readAddress);
  const [college, setCollege] = useState<CollegePage | null>(null);
  const [offer, setOffer] = useState<CollegeOffer | null>(null);

  useEffect(() => {
    if (!address.slug) return;
    let active = true;
    fetchCollegePage(address.slug).then((page) => { if (active) setCollege(page); })
      .catch(() => { if (active) rememberCollege(null); });
    return () => { active = false; };
  }, [address.slug]);

  useEffect(() => {
    if (!address.handoffCode) return;
    redeemHandoff(address.handoffCode).then(onSession)
      .catch((error: Error) => onToast(error.message || "This sign-in link has expired. Please sign in again."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address.handoffCode]);

  useEffect(() => {
    if (!signedIn) return;
    const handoffTo = rememberedHandoff();
    if (handoffTo) {
      rememberHandoff(null);
      createHandoff(sessionToken() || "", handoffTo)
        .then(({ code, slug }) => { window.location.href = `${collegeAddress(slug)}${HANDOFF_PATH}?${HANDOFF_PARAM}=${encodeURIComponent(code)}`; })
        .catch((error: Error) => onToast(error.message));
      return;
    }
    const slug = rememberedCollege();
    if (!slug) return;
    let active = true;
    fetchCollegeOffer(slug).then((next) => {
      if (!active) return;
      if (next.state === "member") rememberCollege(null);
      else setOffer(next);
    }).catch(() => rememberCollege(null));
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  function dismissOffer() {
    rememberCollege(null);
    setOffer(null);
  }

  return { college, offer, dismissOffer };
}
