import { useEffect, useState, type ReactNode } from "react";
import { fetchCatalog, LearnApiError, type CourseSummary } from "../../lib/learnApi";
import type { OpenAgent } from "./LessonBody";
import LearningHub, { COMPANY_TRACK } from "./LearningHub";
import "../LearningDashboard.css";
import "./Learn.css";
import "./CompanyPrep.css";

/**
 * Company Prep: one page for company-specific placement preparation.
 *
 * The lessons are ordinary Learning Hub courses in the "companies" track (content/company-<id>);
 * this page only lists the companies and opens a course in the Learning Hub reader. A company with
 * no course yet shows as "Coming soon". Company names are used only to say which hiring process
 * a course describes: no logos, and every course says it is not official.
 */
interface Company {
  id: string;
  name: string;
  /** Monogram shown in place of a logo. */
  mark: string;
  group: "indian" | "mnc";
  /** Fresher hiring programmes, as candidates know them. */
  programs: string;
  /** Hiring rounds after registration. */
  rounds: string[];
  /** Reported fresher package band, shown only once the course is live. */
  package?: string;
  hue: number;
}

const COMPANIES: Company[] = [
  { id: "tcs", name: "TCS", mark: "TCS", group: "indian", programs: "Ninja · Digital · Prime", rounds: ["NQT", "Technical", "Managerial", "HR"], package: "₹3.4 – 11.5 LPA", hue: 222 },
  { id: "infosys", name: "Infosys", mark: "INF", group: "indian", programs: "Systems Engineer · DSE · SP", rounds: ["Online test", "Technical", "HR"], package: "₹3.6 – 9.5 LPA", hue: 205 },
  { id: "wipro", name: "Wipro", mark: "WIP", group: "indian", programs: "Elite NLTH · Turbo", rounds: ["Online test", "Technical", "HR"], package: "₹3.5 – 6.5 LPA", hue: 262 },
  { id: "hcltech", name: "HCLTech", mark: "HCL", group: "indian", programs: "Graduate Engineer Trainee", rounds: ["Aptitude", "Technical", "HR"], package: "₹4.5 – 10 LPA", hue: 190 },
  { id: "tech-mahindra", name: "Tech Mahindra", mark: "TM", group: "indian", programs: "Associate Software Engineer", rounds: ["Aptitude + English", "Technical", "HR"], package: "₹3.25 – 5.5 LPA", hue: 350 },
  { id: "ltimindtree", name: "LTM (LTIMindtree)", mark: "LTM", group: "indian", programs: "Graduate Engineer Trainee", rounds: ["Aptitude + CS", "Technical", "HR"], package: "₹4 – 6.5 LPA", hue: 160 },
  { id: "accenture", name: "Accenture", mark: "ACN", group: "mnc", programs: "ASE · Advanced ASE", rounds: ["Cognitive + Technical", "Coding", "Communication", "Interview"], package: "₹4.5 – 6.5 LPA", hue: 280 },
  { id: "cognizant", name: "Cognizant", mark: "CTS", group: "mnc", programs: "GenC · GenC Next · GenC Pro", rounds: ["Communication", "Aptitude", "Technical + Coding", "Interviews"], package: "₹4 – 6.75 LPA", hue: 215 },
  { id: "capgemini", name: "Capgemini", mark: "CAP", group: "mnc", programs: "Analyst · Senior Analyst", rounds: ["Technical + Pseudocode", "English", "Game-based aptitude", "Interview"], package: "₹4 – 7.5 LPA", hue: 198 },
  { id: "ibm", name: "IBM", mark: "IBM", group: "mnc", programs: "Associate System Engineer", rounds: ["Coding", "Cognitive games", "Learning Agility + English", "Interview"], package: "₹4.5 – 6.5 LPA", hue: 228 },
];

const courseSlug = (id: string) => `company-${id}`;
const percentOf = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);

function CompanyCard({ company, course, onOpen }: { company: Company; course?: CourseSummary; onOpen: (slug: string) => void }) {
  const live = course?.status === "live";
  const percent = live ? percentOf(course.completed, course.lessons) : 0;
  const style = { ["--h" as string]: String(company.hue) };
  const body = (
    <>
      <span className="cp-card-top">
        <span className="cp-mark" aria-hidden="true">{company.mark}</span>
        <span className={`cp-status ${live ? "is-live" : "is-soon"}`}>{live ? "Ready" : "Coming soon"}</span>
      </span>
      <span className="cp-card-name">
        <b>{company.name}</b>
        <small>{company.programs}</small>
      </span>
      <span className="cp-rounds" aria-label={`${company.rounds.length} rounds: ${company.rounds.join(", ")}`}>
        {company.rounds.map((r, i) => <span key={r} className="cp-round"><i>{i + 1}</i>{r}</span>)}
      </span>
      {live && (
        <>
          <span className="cp-facts">
            {company.package && <span className="cp-fact"><em>Package</em><b>{company.package}</b></span>}
            <span className="cp-fact"><em>Lessons</em><b>{course.lessons}</b></span>
          </span>
          <span className="cp-prog">
            <span className="cp-prog-row"><em>Your progress</em><b>{percent}%</b></span>
            <span className="cp-bar" role="img" aria-label={`${percent}% done`}><i style={{ width: `${percent}%` }} /></span>
          </span>
        </>
      )}
      <span className="cp-btn">{live ? (course.completed > 0 ? "Continue preparing →" : "Start preparing →") : "Coming soon"}</span>
    </>
  );
  return live
    ? <button type="button" className="cp-card" style={style} onClick={() => onOpen(course.slug)} aria-label={`${company.name}: start preparing`}>{body}</button>
    : <div className="cp-card is-soon" style={style} aria-label={`${company.name}: coming soon`}>{body}</div>;
}

export default function CompanyPrep({ onBack, onOpenAgent, onBuyCoins }: { onBack?: () => void; onOpenAgent?: OpenAgent; onBuyCoins?: () => void }) {
  const [courses, setCourses] = useState<Record<string, CourseSummary> | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    fetchCatalog()
      .then((c) => {
        if (!c.access.unlocked) { setLocked(true); return; }
        const list = c.tracks.find((t) => t.id === COMPANY_TRACK)?.courses ?? [];
        setCourses(Object.fromEntries(list.map((x) => [x.slug, x])));
      })
      .catch((err) => (err instanceof LearnApiError && err.status === 402 ? setLocked(true) : setError((err as Error).message)));
  }, [open]);

  const page = (children: ReactNode) => (
    <div className="pv-page ld-page lh-page cp-page">
      <div className="pv-inner ld-inner">
        {onBack && !open && <button className="hp-back" onClick={onBack}>← Back</button>}
        {children}
      </div>
    </div>
  );

  // A company course, or the locked screen, is the Learning Hub's own reader.
  if (open || locked) {
    return page(<LearningHub key={open ?? "locked"} initialCourse={open ?? undefined} rootLabel="Company Prep"
      onExitCourse={() => setOpen(null)} onOpenAgent={onOpenAgent} onBuyCoins={onBuyCoins} />);
  }
  if (error) return page(<p className="form-error" role="alert">{error}</p>);

  const ready = courses ? COMPANIES.filter((c) => courses[courseSlug(c.id)]?.status === "live").length : 0;
  const group = (g: Company["group"]) => COMPANIES.filter((c) => c.group === g);

  return page(
    <>
      <section className="cp-hero">
        <div className="cp-hero-text">
          <span className="cp-hero-eyebrow">Company Prep</span>
          <h1>Crack your dream company</h1>
          <p>Learn exactly how top IT companies hire freshers: the test pattern, practice questions in their style and the interview questions candidates were really asked, with answers.</p>
          <ul className="cp-hero-stats">
            <li><b>{COMPANIES.length}</b><small>top companies</small></li>
            <li><b>{ready}</b><small>ready now</small></li>
            <li><b>3</b><small>interview rounds covered</small></li>
          </ul>
        </div>
        <ol className="cp-steps" aria-label="How Company Prep works">
          <li><i>1</i><span><b>Learn the pattern</b><small>Rounds, sections, time and cut-offs</small></span></li>
          <li><i>2</i><span><b>Practise in their style</b><small>Aptitude, coding and verbal with solutions</small></span></li>
          <li><i>3</i><span><b>Ace the interview</b><small>Technical, managerial and HR Q&amp;A</small></span></li>
        </ol>
      </section>

      {!courses ? <div className="lh-loading" aria-busy="true" /> : (
        <>
          <section className="lh-section">
            <div className="lh-section-head"><span className="lh-eyebrow">Indian IT</span><h2>India's biggest IT recruiters</h2></div>
            <div className="cp-grid">{group("indian").map((c) => <CompanyCard key={c.id} company={c} course={courses[courseSlug(c.id)]} onOpen={setOpen} />)}</div>
          </section>
          <section className="lh-section">
            <div className="lh-section-head"><span className="lh-eyebrow">Global MNCs</span><h2>Multinationals hiring freshers in India</h2></div>
            <div className="cp-grid">{group("mnc").map((c) => <CompanyCard key={c.id} company={c} course={courses[courseSlug(c.id)]} onOpen={setOpen} />)}</div>
          </section>
          <p className="cp-disclaimer">Company Prep is based on publicly reported hiring information and candidate experiences. It is not official material, and SkillDARA is not affiliated with any of these companies. Company names are trademarks of their owners.</p>
        </>
      )}
    </>
  );
}
