import { useEffect, useState, type FormEvent } from "react";
import { fetchPlatformLicence, platformLicencePrices, platformRecordLicence, type LicenceView } from "../../lib/orgApi";
import { rupees } from "../../lib/money";

/** Rupees typed in a form as paise; empty means "not set". */
const toPaise = (value: string) => (value.trim() === "" ? null : Math.round(Number(value) * 100));
const toRupees = (paise: number | null | undefined) => (paise ? String(paise / 100) : "");

/** Platform admin, for one college: its licence, recording a bank transfer, and a negotiated seat price. */
export default function PlatformLicenceForm({ orgId, orgName, onDone, onToast }: {
  orgId: string; orgName: string; onDone: () => void; onToast: (message: string) => void;
}) {
  const [view, setView] = useState<LicenceView | null>(null);
  const [error, setError] = useState("");
  const [record, setRecord] = useState({ seats: 50, months: 12, reference: "", seatPrice: "" });
  const [prices, setPrices] = useState({ price6: "", price12: "", coins: "" });

  useEffect(() => {
    fetchPlatformLicence(orgId).then((v) => {
      setView(v);
      if (v.prices.negotiated) {
        setPrices({ price6: toRupees(v.prices.seat_price["6"]), price12: toRupees(v.prices.seat_price["12"]), coins: String(v.prices.coins_per_seat) });
      }
    }).catch((e: Error) => setError(e.message));
  }, [orgId]);

  async function saveRecord(event: FormEvent) {
    event.preventDefault();
    try {
      const seatPrice = toPaise(record.seatPrice);
      await platformRecordLicence(orgId, { seats: record.seats, months: record.months, reference: record.reference.trim(),
        ...(seatPrice !== null ? { seat_price: seatPrice } : {}) });
      onToast(`${record.seats}-seat licence recorded for ${orgName}.`);
      onDone();
    } catch (e) { setError((e as Error).message); }
  }

  async function savePrices(event: FormEvent) {
    event.preventDefault();
    try {
      setView(await platformLicencePrices(orgId, {
        price_6m: toPaise(prices.price6), price_12m: toPaise(prices.price12), coins_per_seat: prices.coins.trim() ? Number(prices.coins) : null,
      }));
      onToast(`Prices saved for ${orgName}.`);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="org-staff-edit org-licence-admin">
      {error && <p className="form-error" role="alert">{error}</p>}
      {view && (
        <p className="rd-muted">
          Licence: {view.state === "none" ? "none yet" : `${view.state}${view.seats !== null ? `, ${view.students} of ${view.seats} seats used` : ""}`}
          {view.valid_until ? ` · valid until ${new Date(view.valid_until).toLocaleDateString("en-IN")}` : ""}
          {" · "}price {rupees(view.prices.seat_price["6"])} (6 months) / {rupees(view.prices.seat_price["12"])} (12 months) per seat,
          {" "}{view.prices.coins_per_seat} coins per seat each month{view.prices.negotiated ? " (negotiated)" : ""}
        </p>
      )}
      <form onSubmit={(e) => void saveRecord(e)}>
        <h4>Record a bank transfer</h4>
        <div className="org-class-grid three">
          <label className="field"><span>Seats</span>
            <input type="number" min={1} max={100000} value={record.seats || ""} required
              onChange={(e) => setRecord({ ...record, seats: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
          </label>
          <label className="field"><span>Months</span>
            <select value={record.months} onChange={(e) => setRecord({ ...record, months: Number(e.target.value) })}>
              <option value={6}>6</option><option value={12}>12</option>
            </select>
          </label>
          <label className="field"><span>Price per seat, ₹ <small>(blank: the college's price)</small></span>
            <input type="number" min={0} step="0.01" value={record.seatPrice} onChange={(e) => setRecord({ ...record, seatPrice: e.target.value })} />
          </label>
        </div>
        <label className="field"><span>Transfer or invoice reference</span>
          <input value={record.reference} required minLength={2} maxLength={120} placeholder="e.g. NEFT UTR 123456"
            onChange={(e) => setRecord({ ...record, reference: e.target.value })} />
        </label>
        <button className="btn btn-primary btn-sm">Record licence</button>
      </form>
      <form onSubmit={(e) => void savePrices(e)}>
        <h4>Negotiated price for this college <small>(blank: the price list)</small></h4>
        <div className="org-class-grid three">
          <label className="field"><span>6 months, ₹ per seat</span>
            <input type="number" min={0} step="0.01" value={prices.price6} onChange={(e) => setPrices({ ...prices, price6: e.target.value })} />
          </label>
          <label className="field"><span>12 months, ₹ per seat</span>
            <input type="number" min={0} step="0.01" value={prices.price12} onChange={(e) => setPrices({ ...prices, price12: e.target.value })} />
          </label>
          <label className="field"><span>Coins per seat each month</span>
            <input type="number" min={0} value={prices.coins} onChange={(e) => setPrices({ ...prices, coins: e.target.value })} />
          </label>
        </div>
        <div className="org-actions">
          <button className="btn btn-outline btn-sm">Save prices</button>
          <button type="button" className="link-btn" onClick={onDone}>Close</button>
        </div>
      </form>
    </div>
  );
}
