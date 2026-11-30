import { useEffect, useState } from "react";
import {
  downloadCollegeExport, downloadCollegeReport, fetchCollegeReport, fetchUniversityColleges,
  type CollegeReport, type ReportGroup, type UniversityColleges,
} from "../../lib/orgApi";

const score = (value: number | null | undefined) => (value === null || value === undefined ? "—" : String(value));

function Groups({ title, rows }: { title: string; rows: ReportGroup[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="org-card">
      <h3>{title}</h3>
      <table className="admin-table">
        <thead><tr><th>Group</th><th>Students</th><th>Average readiness</th></tr></thead>
        <tbody>{rows.map((g) => <tr key={g.name}><td>{g.name}</td><td>{g.learners}</td><td>{score(g.average_readiness)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

/** The college dashboard's Reports tab: the management report on screen, as a
 * PDF, and (owner and admins) everything the college holds as a zip. */
export default function ReportsPanel({ orgId, canExport, onToast }: { orgId: string; canExport: boolean; onToast: (m: string) => void }) {
  const [report, setReport] = useState<CollegeReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"pdf" | "export" | null>(null);

  useEffect(() => {
    fetchCollegeReport(orgId).then(setReport).catch((e: Error) => setError(e.message));
  }, [orgId]);

  async function save(kind: "pdf" | "export") {
    setBusy(kind);
    try {
      const name = kind === "pdf" ? await downloadCollegeReport(orgId) : await downloadCollegeExport(orgId);
      onToast(`${name} downloaded.`);
    } catch (e) { onToast((e as Error).message); } finally { setBusy(null); }
  }

  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!report) return <div className="org-skeleton" />;
  const t = report.totals;
  return (
    <div className="org-licence">
      <section className="org-card">
        <div className="org-card-head">
          <h3>Placement readiness report</h3>
          <div className="org-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void save("pdf")}>
              {busy === "pdf" ? "Preparing…" : "Download PDF"}
            </button>
            {canExport && (
              <button type="button" className="btn btn-outline btn-sm" disabled={busy !== null} onClick={() => void save("export")}>
                {busy === "export" ? "Preparing…" : "Download all data"}
              </button>
            )}
          </div>
        </div>
        <dl className="org-licence-facts">
          <div><dt>Students</dt><dd>{t.learners}</dd></div>
          <div><dt>Sharing progress</dt><dd>{t.sharing}</dd></div>
          <div><dt>Active in 7 days</dt><dd>{t.active_7d}</dd></div>
          <div><dt>Inactive 14+ days</dt><dd>{t.inactive_14d}</dd></div>
          <div><dt>Average readiness</dt><dd>{score(t.average_readiness)}</dd></div>
          <div><dt>Requests this month</dt><dd>{report.usage_month.calls}</dd></div>
        </dl>
        {canExport && <p className="rd-muted">"Download all data" is a zip of your students, their levels and readiness, licences and the chats of
          students who share their progress. Each download is recorded in the access log.</p>}
      </section>
      <div className="org-grid-2">
        <Groups title="By department" rows={report.by_department} />
        <Groups title="By year" rows={report.by_year} />
      </div>
      <div className="org-grid-2">
        {report.weakest_areas.length > 0 && (
          <section className="org-card">
            <h3>Areas that most need work</h3>
            <table className="admin-table">
              <thead><tr><th>Area</th><th>Average score</th><th>Students</th></tr></thead>
              <tbody>{report.weakest_areas.map((a) => <tr key={a.agent}><td>{a.label}</td><td>{a.average}</td><td>{a.learners}</td></tr>)}</tbody>
            </table>
          </section>
        )}
        {report.top_gaps.length > 0 && (
          <section className="org-card">
            <h3>Skill gaps named most often</h3>
            <ul className="org-code-list">{report.top_gaps.map((g) => <li key={g.gap}><span>{g.gap}</span><small>{g.learners} students</small></li>)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** A university's Colleges tab: each college in totals only (no student names). */
export function UniversityPanel({ orgId }: { orgId: string }) {
  const [data, setData] = useState<UniversityColleges | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetchUniversityColleges(orgId).then(setData).catch((e: Error) => setError(e.message));
  }, [orgId]);
  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!data) return <div className="org-skeleton" />;
  return (
    <section className="org-card">
      <h3>Your colleges</h3>
      {data.colleges.length === 0 ? <p className="rd-muted">No colleges are under your university yet. SkillDARA links them for you.</p> : (
        <table className="admin-table">
          <thead><tr><th>College</th><th>Students</th><th>Average readiness</th><th>Active in 7 days</th><th>Requests this month</th><th>Licence</th></tr></thead>
          <tbody>{data.colleges.map((c) => (
            <tr key={c.id}>
              <td className="admin-table-primary">{c.name}</td><td>{c.totals.learners}</td><td>{score(c.totals.average_readiness)}</td>
              <td>{c.totals.active_7d}</td><td>{c.usage_month.calls}</td>
              <td>{c.licence.state === "none" ? "None" : `${c.licence.students} / ${c.licence.seats ?? "—"} seats`}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="rd-muted">Totals only: students agreed to share with their own college, so their names are not shown here.</p>
    </section>
  );
}
