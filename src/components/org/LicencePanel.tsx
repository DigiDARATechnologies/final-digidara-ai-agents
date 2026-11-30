import { useCallback, useEffect, useState } from "react";
import { downloadInvoice, loadRazorpay, verifyBillingPayment } from "../../lib/billingApi";
import { rupees } from "../../lib/money";
import { fetchLicence, orderLicence, quoteLicence, type LicenceQuote, type LicenceView, type OrgLicence } from "../../lib/orgApi";

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

type CheckoutResponse = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void };
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

const STATE_TEXT: Record<LicenceView["state"], string> = {
  none: "No licence yet",
  active: "Active",
  grace: "Ended: in its grace period",
  expired: "Ended",
};

function Status({ licence }: { licence: LicenceView }) {
  if (licence.state === "none") {
    return <p className="rd-muted">Your college has no seat licence yet. Students can still join and use their own coins. With a licence every
      student gets college coins each month.</p>;
  }
  const current = licence.current;
  return (
    <dl className="org-licence-facts">
      <div><dt>Status</dt><dd className={`org-licence-state org-licence-${licence.state}`}>{STATE_TEXT[licence.state]}</dd></div>
      {licence.seats !== null && <div><dt>Seats used</dt><dd>{licence.students} of {licence.seats}</dd></div>}
      <div><dt>Valid until</dt><dd>{day(licence.valid_until)}</dd></div>
      {licence.grace_until && <div><dt>College coins stop on</dt><dd>{day(licence.grace_until)}</dd></div>}
      {current && <div><dt>Coins per student each month</dt><dd>{current.coins_per_seat}</dd></div>}
    </dl>
  );
}

function BuyForm({ orgId, licence, onBought, onToast }: { orgId: string; licence: LicenceView; onBought: () => void; onToast: (m: string) => void }) {
  const [seats, setSeats] = useState(() => Math.max(licence.prices.min_seats, licence.seats ?? licence.students));
  const [months, setMonths] = useState(12);
  const [gstin, setGstin] = useState("");
  const [quote, setQuote] = useState<LicenceQuote | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const gstinValue = gstin.replace(/\s+/g, "").toUpperCase();
  const gstinError = gstinValue && !GSTIN_PATTERN.test(gstinValue) ? "Enter a valid 15-character GSTIN, e.g. 33ABCDE1234F1Z5, or leave it empty." : "";

  useEffect(() => {
    let active = true;
    setError("");
    if (seats < licence.prices.min_seats) {
      setQuote(null);
      setError(`Choose at least ${licence.prices.min_seats} seats.`);
      return;
    }
    quoteLicence(orgId, seats, months).then((q) => { if (active) setQuote(q); })
      .catch((e: Error) => { if (active) { setQuote(null); setError(e.message); } });
    return () => { active = false; };
  }, [orgId, seats, months, licence.prices.min_seats]);

  async function pay() {
    if (gstinError) { onToast(gstinError); return; }
    setBusy(true);
    try {
      const order = await orderLicence(orgId, seats, months, gstinValue || undefined);
      await loadRazorpay();
      const Razorpay = (window as unknown as { Razorpay: RazorpayConstructor }).Razorpay;
      const checkout = new Razorpay({
        key: order.key_id, amount: order.amount, currency: order.currency, name: "SkillDARA", description: order.name, order_id: order.order_id,
        prefill: order.prefill, readonly: order.readonly ?? { email: true }, theme: { color: "#365f91" },
        handler: async (response: CheckoutResponse) => {
          try {
            await verifyBillingPayment(response);
            onToast(`Payment verified. ${seats} seats are active; every student gets their college coins.`);
            onBought();
          } catch (e) { onToast((e as Error).message); } finally { setBusy(false); }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on("payment.failed", (response) => { onToast(response.error?.description || "Payment failed."); setBusy(false); });
      checkout.open();
    } catch (e) { onToast((e as Error).message); setBusy(false); }
  }

  const renewing = licence.state !== "none";
  return (
    <section className="org-card">
      <h3>{renewing ? "Renew or add seats" : "Buy a seat licence"}</h3>
      <p className="rd-muted">
        {renewing ? "A new licence starts when the current one ends." : "The licence starts as soon as the payment is confirmed."}{" "}
        Each seat is one student; staff and admins need none.
      </p>
      <div className="org-licence-form">
        <label className="field"><span>Seats (students)</span>
          <input type="number" min={licence.prices.min_seats} max={100000} value={seats || ""}
            onChange={(e) => setSeats(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </label>
        <fieldset className="org-licence-months">
          <legend>Period</legend>
          {[6, 12].map((m) => (
            <label key={m} className="org-check">
              <input type="radio" name="licence-months" checked={months === m} onChange={() => setMonths(m)} />
              {m} months · {rupees(licence.prices.seat_price[String(m)])} per seat
            </label>
          ))}
        </fieldset>
        <label className="field"><span>GSTIN <small>(optional, printed on the invoice)</small></span>
          <input value={gstin} maxLength={20} placeholder="33ABCDE1234F1Z5" onChange={(e) => setGstin(e.target.value)} />
        </label>
      </div>
      {gstinError && <p className="form-error" role="alert">{gstinError}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {quote && (
        <div className="org-licence-quote" aria-live="polite">
          <span>{quote.seats} seats × {rupees(quote.seat_price)} = {rupees(quote.subtotal)}</span>
          <span>GST {licence.prices.gst_percent}%: {rupees(quote.gst)}</span>
          <strong>Total {rupees(quote.total)}</strong>
          <span className="rd-muted">{quote.coins_per_seat} coins per student every month</span>
        </div>
      )}
      <button type="button" className="btn btn-primary" disabled={busy || !quote || Boolean(gstinError)} onClick={() => void pay()}>
        {busy ? "Opening payment…" : quote ? `Pay ${rupees(quote.total)}` : "Pay"}
      </button>
      <p className="rd-muted">Prefer a bank transfer or a purchase order? Write to SkillDARA support and we will record your licence.</p>
    </section>
  );
}

function History({ rows, onToast }: { rows: OrgLicence[]; onToast: (m: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  async function invoice(paymentId: string) {
    setBusy(paymentId);
    try { await downloadInvoice(paymentId); } catch (e) { onToast((e as Error).message); } finally { setBusy(null); }
  }
  if (rows.length === 0) return null;
  return (
    <section className="org-card">
      <h3>Licence history</h3>
      <table className="admin-table">
        <thead><tr><th>Seats</th><th>Period</th><th>From</th><th>Until</th><th>Amount</th><th>Paid</th><th /></tr></thead>
        <tbody>{rows.map((row) => (
          <tr key={row.id}>
            <td>{row.seats}</td><td>{row.months} months</td><td>{day(row.starts_at)}</td><td>{day(row.ends_at)}</td>
            <td>{rupees(row.total)}</td><td>{row.paid_online ? "Online" : row.reference || "Recorded by SkillDARA"}</td>
            <td>{row.payment_id && (
              <button type="button" className="link-btn" disabled={busy === row.payment_id} onClick={() => void invoice(row.payment_id as string)}>
                {busy === row.payment_id ? "Preparing…" : "Invoice"}
              </button>
            )}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

/** The college dashboard's Licence tab: status, seats used, buying or renewing, and history. Staff see it; only the owner and admins buy. */
export default function LicencePanel({ orgId, canBuy, onToast }: { orgId: string; canBuy: boolean; onToast: (m: string) => void }) {
  const [licence, setLicence] = useState<LicenceView | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    fetchLicence(orgId).then((view) => { setLicence(view); setError(""); }).catch((e: Error) => setError(e.message));
  }, [orgId]);
  useEffect(load, [load]);

  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!licence) return <div className="org-skeleton" />;
  return (
    <div className="org-licence">
      <section className="org-card">
        <h3>Seat licence</h3>
        <Status licence={licence} />
      </section>
      {canBuy ? <BuyForm orgId={orgId} licence={licence} onBought={load} onToast={onToast} />
        : <p className="rd-muted">Your college's owner or an admin can buy or renew the licence.</p>}
      <History rows={licence.history} onToast={onToast} />
    </div>
  );
}
