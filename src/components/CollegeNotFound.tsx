import { COLLEGE_BASE_DOMAIN, MAIN_ORIGIN } from "../lib/collegeEnv";
import "./CollegeNotFound.css";

/** <name>.skilldara.com where no college has that address: only the
 * subdomains organizations created are real, everything else lands here. */
export default function CollegeNotFound({ name, onRetry }: { name: string; onRetry: () => void }) {
  return (
    <main className="college-missing">
      <div className="college-missing-card">
        <span className="college-missing-code" aria-hidden="true">404</span>
        <h1>No college at this address</h1>
        <p><b>{name}.{COLLEGE_BASE_DOMAIN}</b> is not an organization's address on SkillDARA. Check the spelling with your
          college, or go to SkillDARA.</p>
        <div className="college-missing-actions">
          <a className="btn btn-primary" href={MAIN_ORIGIN}>Go to SkillDARA</a>
          <button type="button" className="btn btn-outline" onClick={onRetry}>Try again</button>
        </div>
      </div>
    </main>
  );
}
