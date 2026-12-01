import { useState } from "react";
import { joinCollegeByEmail, type CollegeOffer } from "../lib/orgApi";
import "./CollegeJoinPrompt.css";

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
      <div className="modal-card cjp-card" role="dialog" aria-modal="true" aria-labelledby="college-join-title">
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
            <div className="cjp-actions">
              <button type="button" className="btn btn-outline" onClick={onClose}>Not now</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void join()}>
                {busy ? "Joining…" : `Join ${offer.name}`}
              </button>
            </div>
          </>
        )}
        {offer.state === "code" && (
          <>
            <p>Your email is on {offer.name}'s student list. Enter the join code your staff gave you to join.</p>
            <div className="cjp-actions">
              <button type="button" className="btn btn-outline" onClick={onClose}>Not now</button>
              <button type="button" className="btn btn-primary" onClick={onUseCode}>Enter join code</button>
            </div>
          </>
        )}
        {offer.state === "not_listed" && (
          <>
            {offer.email_verified === false ? (
              <p>Verify your email first. {offer.name} lets in only the emails its staff added to their student list.</p>
            ) : (
              <p><b>{offer.email || "Your email"}</b> is not on {offer.name}'s student list yet, so a join code cannot let you in.</p>
            )}
            <p className="rd-muted">Ask your staff to add this email to their student list, then come back and enter their join code.</p>
            <div className="cjp-actions">
              <button type="button" className="btn btn-primary" onClick={onClose}>OK</button>
            </div>
          </>
        )}
        {offer.state === "full" && (
          <>
            <p>Every seat of {offer.name}'s licence is taken. Please ask your college to add seats.</p>
            <div className="cjp-actions"><button type="button" className="btn btn-outline" onClick={onClose}>OK</button></div>
          </>
        )}
        {offer.state === "other_organization" && (
          <>
            <p>You already belong to another organization. Leave it first from the Organization page to join {offer.name}.</p>
            <div className="cjp-actions"><button type="button" className="btn btn-outline" onClick={onClose}>OK</button></div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
