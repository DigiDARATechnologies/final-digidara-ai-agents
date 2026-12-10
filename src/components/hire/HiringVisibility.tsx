/** On the learner's Job readiness page: whether SkillDARA's hiring partners can see
 * them. Learners at or above the readiness bar join the talent pool automatically;
 * they can hide (and show) themselves here. */
import { useEffect, useState } from "react";
import { fetchHiringVisibility, setHiringHidden, type HiringVisibility as Visibility } from "../../lib/hiringApi";
import "./HiringVisibility.css";

export default function HiringVisibility({ onToast }: { onToast?: (message: string) => void }) {
  const [state, setState] = useState<Visibility | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetchHiringVisibility().then(setState).catch(() => undefined); }, []);

  if (!state) return null;
  const bar = Math.round(state.min_readiness);
  const score = state.score === null ? null : Math.round(state.score);

  async function toggle() {
    if (!state) return;
    setBusy(true);
    try {
      const next = await setHiringHidden(!state.hidden);
      setState(next);
      onToast?.(next.hidden ? "Hiring partners can no longer see your profile." : "Hiring partners can see your profile again.");
    } catch (e) {
      onToast?.((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="hx-visibility" aria-label="Hiring partners">
      <span className="hx-visibility-icon" aria-hidden="true">{state.eligible && !state.hidden ? "🤝" : "💼"}</span>
      <div className="hx-visibility-text">
        {state.hidden ? (
          <><b>Hidden from hiring partners</b>Companies collaborating with SkillDARA can't see your profile.</>
        ) : state.eligible ? (
          <><b>You're in the SkillDARA talent pool</b>Hiring partners can see your profile and scores — never your email or phone. Our team contacts you when a company wants to interview you.</>
        ) : (
          <>
            <b>Reach {bar} to join the talent pool</b>
            At a Job Readiness Score of {bar}+, companies hiring through SkillDARA can see your profile{score !== null ? ` — you're at ${score}` : ""}.
            {score !== null && <div className="hx-visibility-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (score / bar) * 100)}%` }} /></div>}
          </>
        )}
      </div>
      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void toggle()}>
        {state.hidden ? "Show me to companies" : "Hide me"}
      </button>
    </section>
  );
}
