import { useState } from "react";
import { joinCollegeByEmail, type CollegeOffer } from "../lib/orgApi";

/** After signing in on a college's page: join it with the college email in
 * one click, or go to the join-code screen. Joining is the student's own
 * choice on a screen that says what the college will see (DPDP consent). */
export default function CollegeJoinPrompt({ offer, onJoined, onUseCode, onClose, onToast }: {
  offer: CollegeOffer;
  onJoined: () => void;
  onUseCode: () => void;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    try {
      await joinCollegeByEmail(offer.slug);
      onToast(`You joined ${offer.name}.`);
      onJoined();
    } catch (error) {
      onToast((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay open" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal-card" style={{ maxWidth: 460 }} role="dialog" aria-modal="true" aria-labelledby="college-join-title">
        <div className="modal-head">
          <h3 id="college-join-title">Join {offer.name}</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
        {offer.state === "email" && (
          <>
            <p>Your email is from {offer.name}, so you can join without a code.</p>
            <p className="rd-muted">When you join, {offer.name}'s admins and staff see your readiness, levels, activity and chats.
              You can leave at any time from the Organization page.</p>
            <div className="org-actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void join()}>
                {busy ? "Joining…" : `Join ${offer.name}`}
              </button>
              <button type="button" className="link-btn" onClick={onClose}>Not now</button>
            </div>
          </>
        )}
        {offer.state === "code" && (
          <>
            <p>Enter the join code {offer.name} gave you to join.</p>
            <div className="org-actions">
              <button type="button" className="btn btn-primary" onClick={onUseCode}>Enter join code</button>
              <button type="button" className="link-btn" onClick={onClose}>Not now</button>
            </div>
          </>
        )}
        {offer.state === "full" && (
          <>
            <p>Every seat of {offer.name}'s licence is taken. Please ask your college to add seats.</p>
            <button type="button" className="btn btn-outline" onClick={onClose}>OK</button>
          </>
        )}
        {offer.state === "other_organization" && (
          <>
            <p>You already belong to another organization. Leave it first from the Organization page to join {offer.name}.</p>
            <button type="button" className="btn btn-outline" onClick={onClose}>OK</button>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
