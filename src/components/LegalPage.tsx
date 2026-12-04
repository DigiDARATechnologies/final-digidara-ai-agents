import { useEffect } from "react";
import logoOnLight from "../assets/skilldara-logo.png";
import logoOnDark from "../assets/skilldara-logo-dark.png";
import "./LandingPage.css";
import "./LegalPage.css";
import LandingNav from "./LandingNav";
import { PrivacyContent, TermsContent } from "./LegalModal";
import type { LegalPageKind } from "../lib/legalPaths";

const PAGES: Record<LegalPageKind, { title: string; description: string }> = {
  privacy: {
    title: "Privacy Policy | SkillDARA",
    description: "How SkillDARA collects, uses, stores and protects your personal data, and your rights under India's DPDP Act, 2023.",
  },
  terms: {
    title: "Terms of Service | SkillDARA",
    description: "The terms for using SkillDARA and its AI agents.",
  },
  "data-deletion": {
    title: "Delete your account and data | SkillDARA",
    description: "How to delete your SkillDARA account and personal data, from the website or the app.",
  },
};

/** /privacy, /terms and /data-deletion: the same text as the Terms / Privacy popup,
 *  on a page of its own that anyone can open or link to without signing in. */
export default function LegalPage({ page }: { page: LegalPageKind }) {
  useEffect(() => {
    const meta = PAGES[page];
    document.title = meta.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", meta.description);
    // index.html names the home page as canonical; this page is its own address.
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", `https://www.skilldara.com/${page}`);
    window.scrollTo(0, 0);
  }, [page]);

  const logo = document.documentElement.dataset.theme === "light" ? logoOnLight : logoOnDark;
  const toHomeSection = (id: string) => {
    sessionStorage.setItem("lp_scroll", id);
    window.location.assign("/");
  };
  const toLogin = () => window.location.assign("/login");

  return (
    <div className="lp lp-legal">
      <LandingNav logo={logo} onNavigate={toHomeSection} onLogin={toLogin} onSignup={toLogin} />
      <main className="lp-wrap lp-legal-main">
        {page === "privacy" && <PrivacyContent />}
        {page === "terms" && <TermsContent />}
        {page === "data-deletion" && <DataDeletionContent />}
      </main>
      <footer className="lp-legal-foot">
        <div className="lp-wrap">
          <a href="/">Home</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a> · <a href="/data-deletion">Delete your account</a>
        </div>
      </footer>
    </div>
  );
}

/** The "Data export & deletion" flow (Settings → Privacy & data), written out for
 *  people who are not signed in. Wording follows the Settings screen and the Privacy Policy. */
function DataDeletionContent() {
  return (
    <article className="legal-doc">
      <h2>Delete your SkillDARA account and data</h2>
      <p className="legal-meta">For the SkillDARA website and app, by DigiDARA Technologies.</p>
      <p>
        You can delete your SkillDARA account and personal data at any time, yourself, from Settings.
        Deleting your account also withdraws your consent to processing (see sections 3 and 6 of
        the <a href="/privacy">Privacy Policy</a>).
      </p>

      <h3>Delete it yourself</h3>
      <ol>
        <li>Sign in at <a href="/login">www.skilldara.com</a> or in the SkillDARA app.</li>
        <li>Open <strong>Settings → Privacy &amp; data</strong>.</li>
        <li>Optional: next to <strong>Download My Data</strong>, choose <strong>Download</strong> to keep a copy of your data first.</li>
        <li>Next to <strong>Delete My Account</strong>, choose <strong>Delete Account</strong>.</li>
        <li>Confirm your password (leave it blank if you only sign in with Google) and choose <strong>Delete permanently</strong>.</li>
      </ol>

      <h3>What is deleted</h3>
      <p>
        This permanently erases your SkillDARA account and personal data — name, email, mobile, and
        consent record — and withdraws your consent to processing. It cannot be undone. Your data in
        every SkillDARA agent (chats, practice results, interviews and their recordings, resumes and
        uploads) is erased at the same time; if an agent is briefly unavailable, nothing is deleted and
        you are asked to try again, so an account is never left half-erased.
      </p>

      <h3>What is kept</h3>
      <p>
        Payment records are retained for the period required under applicable tax and accounting law
        even after an account is deleted, since they don't contain your name, email, or mobile number
        on their own. Camera images from proctored tests are deleted automatically after 30 days.
      </p>

      <h3>Can't sign in?</h3>
      <p>
        Email <a href="mailto:support@digidaratechnologies.com">support@digidaratechnologies.com</a> from the
        email address on your account and ask us to delete it. We'll acknowledge your request within
        7 days and resolve it as soon as reasonably possible.
      </p>
    </article>
  );
}
