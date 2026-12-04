import { useEffect, useState } from "react";
import { detectPlatform, type AppPlatform } from "../lib/appPlatform";

const ANDROID_APK_URL = "/downloads/skilldara.apk";
const IOS_STEPS = "Open skilldara.com in Safari, tap Share, then tap Add to Home Screen.";

/** The home page's app buttons: the Android download and the iPhone install steps.
 *  Both are always shown; the visitor's own phone comes first (Android first on desktop). */
export default function AppInstallButtons() {
  const [platform] = useState<AppPlatform>(() =>
    typeof navigator === "undefined" ? "desktop" : detectPlatform(navigator.userAgent, navigator.maxTouchPoints),
  );
  const [iosOpen, setIosOpen] = useState(false);

  useEffect(() => {
    if (!iosOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setIosOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [iosOpen]);

  const android = (
    <a key="android" className="lp-btn lp-btn-outline" href={ANDROID_APK_URL} download>
      Download Android App
    </a>
  );
  const ios = (
    <button key="ios" type="button" className="lp-btn lp-btn-outline" onClick={() => setIosOpen(true)}>
      Install on iPhone
    </button>
  );

  return (
    <>
      <div className="lp-app-row">{platform === "ios" ? [ios, android] : [android, ios]}</div>
      {iosOpen && (
        <div className="modal-overlay open" onClick={(event) => event.target === event.currentTarget && setIosOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 420 }} role="dialog" aria-modal="true" aria-label="Install on iPhone">
            <div className="modal-head">
              <h3>Install on iPhone</h3>
              <button type="button" className="icon-btn" aria-label="Close" autoFocus onClick={() => setIosOpen(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p>{IOS_STEPS}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
