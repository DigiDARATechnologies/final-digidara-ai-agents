import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  addRosterEntry,
  editRosterEntry,
  decideJoinRequest,
  downloadRosterTemplate,
  fetchJoinRequests,
  fetchRoster,
  removeRosterEntry,
  uploadRoster,
  type JoinRequest,
  type RosterEntry,
  type RosterUploadResult,
  type StaffLogin,
} from "../../lib/orgApi";

const STATUS_TEXT: Record<RosterEntry["status"], string> = {
  joined: "Joined",
  waiting: "Has an account, not joined yet",
  not_signed_up: "Not signed up yet",
  other_organization: "In another organization",
};

function when(iso: string | null): string {
  return iso ? new Date(iso.endsWith("Z") ? iso : `${iso}Z`).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";
}

/** Staff upload the organization's student list (Excel or CSV: name, mobile,
 * email). Only listed students can join with the staff member's code; requests
 * made before that rule still wait here for approval. */
export default function StudentListPanel({ orgId, orgName, staff = [], onChanged, onToast }: {
  orgId: string; orgName: string; staff?: StaffLogin[]; onChanged: () => void; onToast: (message: string) => void;
}) {
  const [staffFilter, setStaffFilter] = useState("");
  const [entries, setEntries] = useState<RosterEntry[] | null>(null);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [result, setResult] = useState<RosterUploadResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [one, setOne] = useState({ name: "", email: "", mobile: "" });
  const [oneError, setOneError] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string; email: string; mobile: string } | null>(null);
  const [editError, setEditError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [list, waiting] = await Promise.all([fetchRoster(orgId), fetchJoinRequests(orgId)]);
      setEntries(list);
      setRequests(waiting);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, [orgId]);

  useEffect(() => { void load(); }, [load]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const done = await uploadRoster(orgId, file);
      setResult(done);
      onToast(done.added + done.updated === 0 && done.invalid_count > 0
        ? "No student was added: see the skipped rows below."
        : `${done.added} added, ${done.updated} updated${done.invalid_count ? `, ${done.invalid_count} skipped` : ""}.`);
      await load();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function addOne(event: FormEvent) {
    event.preventDefault();
    if (!one.email.trim()) { setOneError("Email is required."); return; }
    setAdding(true);
    setOneError("");
    try {
      const entry = await addRosterEntry(orgId, { name: one.name.trim(), email: one.email.trim(), mobile: one.mobile.trim() });
      onToast(`${entry.name || entry.email} is on your student list.`);
      setOne({ name: "", email: "", mobile: "" });
      await load();
      onChanged();
    } catch (err) {
      setOneError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function decide(request: JoinRequest, approve: boolean) {
    try {
      await decideJoinRequest(orgId, request.id, approve);
      onToast(approve ? `${request.name} joined ${orgName}.` : `${request.name}'s request was declined.`);
      await load();
      if (approve) onChanged();
    } catch (err) {
      onToast((err as Error).message);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    if (!editing.email.trim()) { setEditError("Email is required."); return; }
    try {
      await editRosterEntry(orgId, editing.id, { name: editing.name.trim(), email: editing.email.trim(), mobile: editing.mobile.trim() });
      setEditing(null);
      setEditError("");
      onToast("Student updated.");
      await load();
    } catch (err) {
      setEditError((err as Error).message);
    }
  }

  async function remove(entry: RosterEntry) {
    if (!window.confirm(`Delete ${entry.email} from the student list? ${entry.status === "joined" ? "They stay in the organization." : "They will not be able to join with a code."}`)) return;
    try {
      await removeRosterEntry(orgId, entry.id);
      await load();
    } catch (err) {
      onToast((err as Error).message);
    }
  }

  const term = search.trim().toLowerCase();
  const staffName = (e: RosterEntry) => staff.find((s) => s.user_id === e.uploaded_by)?.name ?? "";
  const shown = (entries ?? []).filter((e) => (!term || `${e.name} ${e.email} ${e.mobile}`.toLowerCase().includes(term))
    && (!staffFilter || (staffFilter === "none" ? !staffName(e) : e.uploaded_by === staffFilter)));

  return (
    <div className="org-grid-1">
      {requests.length > 0 && (
        <section className="org-card">
          <div className="org-card-head"><h3>Waiting for approval ({requests.length})</h3>
            <span className="rd-muted">Used a join code but not on the student list</span></div>
          <div className="org-table-wrap">
            <table className="org-table compact">
              <thead><tr><th>Learner</th><th>Class</th><th>Code</th><th>Asked</th><th /></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.name}</b><br /><small>{r.email}</small></td>
                    <td>{[r.department, r.year, r.section].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{r.join_code ?? "—"}</td>
                    <td>{when(r.requested_at)}</td>
                    <td className="org-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void decide(r, true)}>Approve</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void decide(r, false)}>Decline</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="org-card">
        <h3>Add one student</h3>
        <form className="org-roster-add" onSubmit={(e) => void addOne(e)}>
          <label className="field"><span>Name <small>(optional)</small></span>
            <input value={one.name} maxLength={255} placeholder="Student name" onChange={(e) => setOne({ ...one, name: e.target.value })} />
          </label>
          <label className="field"><span>Email <small>(required)</small></span>
            <input type="email" required value={one.email} maxLength={255} placeholder="student@college.edu"
              onChange={(e) => setOne({ ...one, email: e.target.value })} />
          </label>
          <label className="field"><span>Mobile <small>(optional)</small></span>
            <input value={one.mobile} maxLength={32} placeholder="9876543210" inputMode="tel" onChange={(e) => setOne({ ...one, mobile: e.target.value })} />
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={adding}>{adding ? "Adding…" : "Add student"}</button>
        </form>
        {oneError && <p className="form-error" role="alert">{oneError}</p>}
      </section>

      <section className="org-card">
        <h3>Upload the student list</h3>
        <p className="rd-muted">
          An Excel (.xlsx) or CSV file with <b>Name</b>, <b>Mobile</b> and <b>Email</b> columns (download the template to see the
          format). <b>Email is required</b> and must be a full address such as <i>name@college.edu</i>; name and mobile are optional.
          Each email can be on the list only once: an email already on the list, or repeated in the file, is skipped.
          Share your join code with these students: when one signs in with an email on your list and enters your code, they
          join {orgName} at once. Anyone whose email is not on your list cannot join with your code.
        </p>
        <div className="org-actions">
          <input ref={input} type="file" hidden accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(e) => void upload(e.target.files?.[0])} />
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Uploading…" : "Choose file"}
          </button>
          <button type="button" className="btn btn-outline btn-sm"
            onClick={() => void downloadRosterTemplate(orgId).catch((err) => onToast((err as Error).message))}>
            Download template
          </button>
          <span className="rd-muted">Up to 5,000 students, 5 MB.</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {result && (
          <div className={`org-upload-result${result.added + result.updated === 0 ? " is-empty" : ""}`} role="status">
            <p><b>{result.added}</b> added · <b>{result.updated}</b> updated · <b>{result.invalid_count}</b> skipped</p>
            {result.invalid_count > 0 && (
              <table className="org-table compact">
                <thead><tr><th>Row</th><th>Email in the file</th><th>Why it was skipped</th></tr></thead>
                <tbody>
                  {result.invalid.map((r) => (
                    <tr key={r.row}><td>{r.row}</td><td>{r.email || "—"}</td><td>{r.reason}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            {result.invalid_count > result.invalid.length && <p className="rd-muted">Showing the first {result.invalid.length} skipped rows.</p>}
          </div>
        )}
      </section>

      <section className="org-card">
        <div className="org-card-head">
          <h3>Student list ({staffFilter ? `${shown.length} of ` : ""}{entries?.length ?? 0})</h3>
          <div className="org-actions">
            {staff.length > 0 && (
              <select className="og-search" value={staffFilter} aria-label="Uploaded by staff" onChange={(e) => setStaffFilter(e.target.value)}>
                <option value="">All staff</option>
                {staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.name}</option>)}
                <option value="none">Uploaded by owner or admin</option>
              </select>
            )}
            <input className="og-search" value={search} placeholder="Search name, email or mobile" onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {entries === null ? <div className="org-skeleton" /> : (
          <div className="org-table-wrap">
            <table className="org-table compact">
              <thead><tr><th>Name</th><th>Email</th><th>Mobile</th>{staff.length > 0 && <th>Staff</th>}<th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {shown.slice(0, 500).map((e) => editing?.id === e.id ? (
                  <tr key={e.id} className="org-roster-editing">
                    <td><input aria-label="Name" value={editing.name} maxLength={255} onChange={(ev) => setEditing({ ...editing, name: ev.target.value })} /></td>
                    <td><input aria-label="Email" type="email" value={editing.email} maxLength={255} onChange={(ev) => setEditing({ ...editing, email: ev.target.value })} /></td>
                    <td><input aria-label="Mobile" value={editing.mobile} maxLength={32} onChange={(ev) => setEditing({ ...editing, mobile: ev.target.value })} /></td>
                    {staff.length > 0 && <td>{staffName(e) || <span className="rd-muted">—</span>}</td>}
                    <td>{editError ? <span className="form-error">{editError}</span> : <span className={`org-chip status-${e.status}`}>{STATUS_TEXT[e.status]}</span>}</td>
                    <td className="org-row-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveEdit()}>Save</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditing(null); setEditError(""); }}>Cancel</button>
                    </td>
                  </tr>
                ) : (
                  <tr key={e.id}>
                    <td>{e.name || "—"}</td><td>{e.email}</td><td>{e.mobile || "—"}</td>
                    {staff.length > 0 && <td>{staffName(e) || <span className="rd-muted">—</span>}</td>}
                    <td><span className={`org-chip status-${e.status}`}>{STATUS_TEXT[e.status]}</span></td>
                    <td className="org-row-actions">
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditing({ id: e.id, name: e.name, email: e.email, mobile: e.mobile }); setEditError(""); }}>Edit</button>
                      <button type="button" className="btn btn-outline btn-sm org-danger" onClick={() => void remove(e)}>Delete</button>
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={staff.length > 0 ? 6 : 5} className="org-empty">{entries.length ? "No student matches." : "No list uploaded yet."}</td></tr>}
              </tbody>
            </table>
            {shown.length > 500 && <p className="rd-muted">Showing the first 500. Search to find others.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
