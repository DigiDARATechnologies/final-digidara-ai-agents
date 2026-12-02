import { useEffect, useState } from "react";
import { createHandoff, redeemHandoff, type TokenResponse } from "../lib/authApi";
import {
  collegeAddress, collegeSlugFromHost, collegeSlugFromPath, leaveHandoffCookie, rememberCollege, rememberHandoff, rememberHandoffPopup,
  rememberedCollege, rememberedHandoff, rememberedHandoffPopup, takeHandoffCookie,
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
  if (handoffTo && /^[a-z0-9-]{3,40}$/.test(handoffTo)) {
    rememberHandoff(handoffTo);
    if (params.get("popup") === "1") rememberHandoffPopup(true);
  }
  return { slug: slug || rememberedCollege(), handoffCode, hostSlug };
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
  // On a <slug>.skilldara.com address: is there a college there? Only the
  // subdomains of real colleges show anything; any other name is "not found".
  const [host, setHost] = useState<"none" | "loading" | "found" | "missing">(address.hostSlug ? "loading" : "none");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!address.slug) return;
    let active = true;
    fetchCollegePage(address.slug).then((page) => {
      if (!active) return;
      setCollege(page);
      if (address.hostSlug) setHost("found");
    }).catch(() => {
      if (!active) return;
      rememberCollege(null);
      if (address.hostSlug) setHost("missing");
    });
    return () => { active = false; };
  }, [address.slug, address.hostSlug, attempt]);

  useEffect(() => {
    if (!address.handoffCode) return;
    redeemHandoff(address.handoffCode).then(onSession)
      .catch((error: Error) => onToast(error.message || "This sign-in link has expired. Please sign in again."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address.handoffCode]);

  // On the college subdomain, signed out: a Google sign-in finished in the
  // small window leaves its one-time code in a shared cookie; pick it up.
  useEffect(() => {
    const hostSlug = address.hostSlug;
    if (signedIn || !hostSlug) return undefined;
    const timer = window.setInterval(() => {
      const code = takeHandoffCookie(hostSlug);
      if (!code) return;
      window.clearInterval(timer);
      redeemHandoff(code).then(onSession)
        .catch((error: Error) => onToast(error.message || "This sign-in has expired. Please sign in again."));
    }, 800);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, address.hostSlug]);

  useEffect(() => {
    if (!signedIn) return;
    const handoffTo = rememberedHandoff();
    if (handoffTo) {
      rememberHandoff(null);
      const popup = rememberedHandoffPopup();
      rememberHandoffPopup(false);
      createHandoff(sessionToken() || "", handoffTo)
        .then(({ code, slug }) => {
          if (popup) {
            // The college page picks the code up; this window's job is done.
            leaveHandoffCookie(slug, code);
            onToast("Signed in. You can close this window.");
            window.close();
            return;
          }
          window.location.href = `${collegeAddress(slug)}${HANDOFF_PATH}?${HANDOFF_PARAM}=${encodeURIComponent(code)}`;
        })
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

  const retryHost = () => { setHost("loading"); setAttempt((n) => n + 1); };

  return { college, offer, dismissOffer, collegeHost: host, collegeHostName: address.hostSlug, retryHost };
}
