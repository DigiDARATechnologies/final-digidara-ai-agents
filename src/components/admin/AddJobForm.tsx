import { useState, type FormEvent } from "react";
import { adminCreateJob, type ManualJobInput } from "../../lib/jobFetchApi";

const EMPTY: ManualJobInput = {
  title: "", company: "", apply_url: "", location: "", work_mode: "onsite", employment_type: "Full-time", category: "",
  description: "", skills: "", salary_text: "", experience_min: "", experience_max: "", expires_at: "",
};

/** Admin → Job Agent → "Add a job": a job posted by hand. It is active at once
 * and shown to learners whose role, location and degree match, like a fetched
 * job, labelled "Added by SkillDARA". */
export default function AddJobForm({ categories, onAdded, onCancel }: {
  categories: { id: string; label: string }[];
  onAdded: (title: string) => void;
  onCancel: () => void;
}) {
  const [job, setJob] = useState<ManualJobInput>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<ManualJobInput>) => setJob({ ...job, ...patch });
  const today = new Date().toISOString().slice(0, 10);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!job.title.trim() || !job.company.trim() || !job.apply_url.trim()) { setError("Title, company and apply link are required."); return; }
    setBusy(true);
    setError("");
    try {
      // Empty optional fields are left out, so the server works them out (category, salary) as for a fetched job.
      const body = Object.fromEntries(Object.entries(job).map(([k, v]) => [k, String(v ?? "").trim()]).filter(([, v]) => v)) as unknown as ManualJobInput;
      await adminCreateJob(body);
      onAdded(job.title.trim());
      setJob(EMPTY);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-add-job" onSubmit={(e) => void save(e)}>
      <div className="admin-add-job-head">
        <h3>Add a job</h3>
        <p>It goes live at once and is shown to learners whose target role, location and degree match, labelled “Added by SkillDARA”.</p>
      </div>
      <div className="admin-add-job-grid">
        <label className="field"><span>Job title *</span>
          <input value={job.title} maxLength={200} placeholder="Junior Data Analyst" onChange={(e) => set({ title: e.target.value })} required />
        </label>
        <label className="field"><span>Company *</span>
          <input value={job.company} maxLength={200} placeholder="Acme Analytics" onChange={(e) => set({ company: e.target.value })} required />
        </label>
        <label className="field admin-add-job-wide"><span>Apply link *</span>
          <input type="url" value={job.apply_url} placeholder="https://company.com/careers/123" onChange={(e) => set({ apply_url: e.target.value })} required />
        </label>
        <label className="field"><span>Location</span>
          <input value={job.location} maxLength={200} placeholder="Chennai, Tamil Nadu" onChange={(e) => set({ location: e.target.value })} />
        </label>
        <label className="field"><span>Work mode</span>
          <select value={job.work_mode} onChange={(e) => set({ work_mode: e.target.value })}>
            <option value="onsite">On-site</option>
            <option value="hybrid">Hybrid</option>
            <option value="remote">Remote</option>
          </select>
        </label>
        <label className="field"><span>Job type</span>
          <select value={job.employment_type} onChange={(e) => set({ employment_type: e.target.value })}>
            <option>Full-time</option>
            <option>Internship</option>
            <option>Part-time</option>
            <option>Contract</option>
          </select>
        </label>
        <label className="field"><span>Category</span>
          <select value={job.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">Work it out from the title</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Experience from (years)</span>
          <input type="number" min={0} max={40} step={0.5} value={job.experience_min} placeholder="0" onChange={(e) => set({ experience_min: e.target.value })} />
        </label>
        <label className="field"><span>Experience to (years)</span>
          <input type="number" min={0} max={40} step={0.5} value={job.experience_max} placeholder="2" onChange={(e) => set({ experience_max: e.target.value })} />
        </label>
        <label className="field"><span>Salary</span>
          <input value={job.salary_text} maxLength={120} placeholder="₹3–4 LPA" onChange={(e) => set({ salary_text: e.target.value })} />
        </label>
        <label className="field"><span>Closing date</span>
          <input type="date" min={today} value={job.expires_at} onChange={(e) => set({ expires_at: e.target.value })} />
        </label>
        <label className="field admin-add-job-wide"><span>Skills <small>(comma separated)</small></span>
          <input value={job.skills} placeholder="SQL, Excel, Power BI" onChange={(e) => set({ skills: e.target.value })} />
        </label>
        <label className="field admin-add-job-full"><span>Description</span>
          <textarea rows={5} value={job.description} maxLength={20000} placeholder="What the role does, who can apply, how to apply…"
            onChange={(e) => set({ description: e.target.value })} />
        </label>
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="admin-add-job-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? "Publishing…" : "Publish job"}</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
