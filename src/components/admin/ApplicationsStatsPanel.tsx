import { useEffect, useState } from "react";
import {
  adminApplicationStats,
  adminUserApplications,
  type ApplicationStats,
  type StudentApplication,
} from "../../lib/jobFetchApi";
import type { AdminUserRow } from "../../lib/adminApi";
import { formatDate, formatNumber } from "./adminFormat";

const PERIODS = [7, 30, 90, 365];

/** "2026-12-10" (a calendar day, no time) as "10 Dec 2026". */
function formatDay(day: string): string {
  const date = new Date(`${String(day).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? String(day) : date.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
}

function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="admin-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}

function CountTable({ title, label, rows }: { title: string; label: string; rows: Array<{ name: string; count: number }> }) {
  return (
    <>
      <h4>{title}</h4>
      <div className="admin-table-card">
        <table className="admin-table">
          <thead><tr><th>{label}</th><th>Applications</th></tr></thead>
          <tbody>
            {rows.map((row) => <tr key={row.name}><td className="admin-table-primary">{row.name}</td><td>{formatNumber(row.count)}</td></tr>)}
            {!rows.length && <tr><td colSpan={2} className="admin-table-empty">No applications in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Which students applied to which jobs, and who opened apply links.
 *  An application is a job the student marked as applied (or gave a status);
 *  an apply click is the student opening the job's application page. */
export default function ApplicationsStatsPanel({ people }: { people: Record<string, AdminUserRow> }) {
  const [days, setDays] = useState(30);
  // What the last request answered, and for which period: while it is for
  // another period than the one chosen, the new numbers are loading.
  const [loaded, setLoaded] = useState<{ days: number; stats: ApplicationStats | null; error: string | null } | null>(null);
  const [student, setStudent] = useState<{ id: string; rows: StudentApplication[] | null; error?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminApplicationStats(days)
      .then((result) => { if (!cancelled) setLoaded({ days, stats: result, error: null }); })
      .catch((err) => { if (!cancelled) setLoaded({ days, stats: null, error: (err as Error).message }); });
    return () => { cancelled = true; };
  }, [days]);
  const loading = loaded?.days !== days;
  const stats = loading ? null : loaded.stats;
  const error = loading ? null : loaded.error;

  function showStudent(userId: string) {
    setStudent({ id: userId, rows: null });
    adminUserApplications(userId)
      .then((result) => setStudent((current) => (current?.id === userId ? { id: userId, rows: result.applications } : current)))
      .catch((err) => setStudent((current) => (current?.id === userId ? { id: userId, rows: [], error: (err as Error).message } : current)));
  }

  const name = (userId: string, fallback?: string | null) => people[userId]?.name || fallback || userId;
  const summary = stats?.summary;
  const interviews = stats ? stats.by_status.filter((row) => row.status === "interview" || row.status === "offer")
    .reduce((total, row) => total + Number(row.applications || 0), 0) : 0;

  return (
    <div className="admin-section">
      <div className="admin-filter-bar">
        <div className="admin-filter-field">
          <label>Period</label>
          <select value={days} onChange={(e) => { setDays(Number(e.target.value)); setStudent(null); }}>
            {PERIODS.map((period) => <option key={period} value={period}>Last {period} days</option>)}
          </select>
        </div>
      </div>

      {error && <div className="admin-error">{error}</div>}
      {loading && <div className="admin-loading">Loading…</div>}

      {!loading && stats && summary && (
        <>
          <div className="admin-kpis">
            <Kpi label="Applications" value={formatNumber(summary.applications)} note={`to ${formatNumber(summary.jobs_applied_to)} different jobs`} />
            <Kpi label="Students who applied" value={formatNumber(summary.students_applied)}
              note={`${summary.percent_of_students_applied}% of ${formatNumber(summary.students)} students`} />
            <Kpi label="Apply-link clicks" value={formatNumber(summary.apply_clicks)} note={`by ${formatNumber(summary.students_clicked)} students`} />
            <Kpi label="Opened, not marked applied" value={formatNumber(summary.clicked_not_marked)} note="may have applied on the employer's site" />
            <Kpi label="Interviews or offers" value={formatNumber(interviews)} note="as the students reported" />
          </div>
          <p className="admin-table-empty" style={{ textAlign: "left" }}>
            An application is a job the student marked as applied, or gave a status such as interview or offer.
            An apply-link click is the student opening the job's application page from the chat or the dashboard;
            the portal cannot see whether they finished applying on the employer's site.
          </p>

          <h4>Students</h4>
          <div className="admin-table-card">
            <table className="admin-table">
              <thead><tr><th>Student</th><th>Applications</th><th>Interviews / offers</th><th>Apply clicks</th><th>Last activity</th><th /></tr></thead>
              <tbody>
                {stats.students.map((row) => (
                  <tr key={row.user_id}>
                    <td className="admin-table-primary">
                      {name(row.user_id, row.full_name)}
                      {people[row.user_id]?.email && <><br /><small>{people[row.user_id].email}</small></>}
                    </td>
                    <td>{formatNumber(row.applications)}</td>
                    <td>{formatNumber(row.interviews_or_offers)}</td>
                    <td>{formatNumber(row.apply_clicks)}</td>
                    <td>{formatDate(row.last_activity_at)}</td>
                    <td><button className="btn btn-outline btn-sm" onClick={() => showStudent(row.user_id)}>View jobs</button></td>
                  </tr>
                ))}
                {!stats.students.length && <tr><td colSpan={6} className="admin-table-empty">No student applied or opened an apply link in this period.</td></tr>}
              </tbody>
            </table>
          </div>

          {student && (
            <>
              <h4>Jobs of {name(student.id)} <button className="btn btn-outline btn-sm" onClick={() => setStudent(null)}>Close</button></h4>
              {student.error && <div className="admin-error">{student.error}</div>}
              <div className="admin-table-card">
                <table className="admin-table">
                  <thead><tr><th>Job</th><th>Status</th><th>Applied</th><th>Apply clicks</th><th>Last click</th></tr></thead>
                  <tbody>
                    {student.rows === null && <tr><td colSpan={5} className="admin-table-empty">Loading…</td></tr>}
                    {student.rows?.map((job) => (
                      <tr key={job.id}>
                        <td className="admin-table-primary">{job.title}<br /><small>{job.company}{job.location ? ` · ${job.location}` : ""}</small></td>
                        <td>{job.application_status || "Opened only"}</td>
                        <td>{formatDate(job.applied_at)}</td>
                        <td>{formatNumber(job.apply_clicks)}</td>
                        <td>{formatDate(job.last_apply_click_at)}</td>
                      </tr>
                    ))}
                    {student.rows?.length === 0 && !student.error && <tr><td colSpan={5} className="admin-table-empty">No jobs yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <h4>Most applied jobs</h4>
          <div className="admin-table-card">
            <table className="admin-table">
              <thead><tr><th>Job</th><th>Location</th><th>Applications</th></tr></thead>
              <tbody>
                {stats.top_jobs.map((job) => (
                  <tr key={job.id}><td className="admin-table-primary">{job.title}<br /><small>{job.company}</small></td><td>{job.location || "—"}</td><td>{formatNumber(job.applications)}</td></tr>
                ))}
                {!stats.top_jobs.length && <tr><td colSpan={3} className="admin-table-empty">No applications in this period.</td></tr>}
              </tbody>
            </table>
          </div>

          <CountTable title="By status" label="Status" rows={stats.by_status.map((row) => ({ name: row.status, count: row.applications }))} />
          <CountTable title="By company" label="Company" rows={stats.by_company.map((row) => ({ name: row.company, count: row.applications }))} />
          <CountTable title="By role category" label="Category" rows={stats.by_category.map((row) => ({ name: row.category, count: row.applications }))} />
          <CountTable title="By location" label="Location" rows={stats.by_location.map((row) => ({ name: row.location, count: row.applications }))} />
          <CountTable title="By job source" label="Source" rows={stats.by_source.map((row) => ({ name: row.source, count: row.applications }))} />

          <h4>Day by day</h4>
          <div className="admin-table-card">
            <table className="admin-table">
              <thead><tr><th>Day</th><th>Applications</th><th>Students</th></tr></thead>
              <tbody>
                {stats.daily.map((row) => <tr key={row.day}><td>{formatDay(row.day)}</td><td>{formatNumber(row.applications)}</td><td>{formatNumber(row.students)}</td></tr>)}
                {!stats.daily.length && <tr><td colSpan={3} className="admin-table-empty">No applications in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
