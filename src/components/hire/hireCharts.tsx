/** Charts for the hiring partner portal. One accent hue (brand indigo) on a light
 * surface; thin marks, hairline grid, and every value reachable without hovering
 * (printed on the mark or in a table view). */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Band } from "../../lib/hiringApi";

const ACCENT = "#4f46e5";
const TRACK = "#e0e7ff";
const GRID = "#e7e9f0";
const AXIS = "#c2c7d4";

/** A 0–100 score as a ring meter: the fill is the score, the track a lighter step of the same hue. */
export function ScoreRing({ score, size = 132, stroke = 11, caption }: { score: number; size?: number; stroke?: number; caption?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, score));
  return (
    <div className="hx-ring" style={{ width: size, height: size }} role="img" aria-label={`Job readiness ${Math.round(value)} out of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TRACK} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ACCENT} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="hx-ring-fill" />
      </svg>
      <div className="hx-ring-text">
        <strong style={{ fontSize: Math.round(size * 0.3) }}>{Math.round(value)}</strong>
        <small>{caption ?? "/ 100"}</small>
      </div>
    </div>
  );
}

/** The readiness band as a status pill: icon + label, never colour alone. */
export function BandPill({ band, label }: { band: Band; label: string }) {
  const icon = band === "job_ready" ? "✓" : band === "almost_ready" ? "↗" : "•";
  return <span className={`hx-band hx-band-${band}`}><span aria-hidden="true">{icon}</span>{label}</span>;
}

/** One meter per named row, each against 100, bars aligned; the figure sits at the end. */
export function MeterList({ rows }: { rows: { key: string; label: string; value: number | null; note?: string }[] }) {
  return (
    <ul className="hx-meters">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="hx-meter-label">
            <span>{row.label}</span>
            {row.note && <small>{row.note}</small>}
          </div>
          <div className="hx-meter-track" aria-hidden="true">
            {row.value !== null && <span style={{ width: `${Math.max(2, Math.min(100, row.value))}%` }} />}
          </div>
          <b className="hx-meter-value">{row.value === null ? <span className="hx-dim">Not assessed</span> : Math.round(row.value)}</b>
        </li>
      ))}
    </ul>
  );
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Job readiness over time: a 2px line with a light wash, a crosshair that snaps to
 * the nearest check, and a table view with every value. */
export function TrendChart({ points, threshold }: { points: { overall: number; computed_at: string }[]; threshold: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const height = 270;
  const pad = { top: 16, right: 44, bottom: 30, left: 34 };
  const plotW = Math.max(10, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const n = points.length;
  const x = (i: number) => pad.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => pad.top + (1 - v / 100) * plotH;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.overall).toFixed(1)}`).join(" ");
  const area = n > 1 ? `${line} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : "";
  const last = points[n - 1];
  const shown = active ?? null;

  function pick(event: PointerEvent<SVGRectElement>) {
    const box = (event.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = event.clientX - box.left;
    let best = 0;
    for (let i = 1; i < n; i += 1) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setActive(best);
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!n) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setActive((current) => Math.max(0, Math.min(n - 1, (current ?? n - 1) + step)));
    }
  }

  if (!n) return <p className="hx-dim">No readiness history yet.</p>;

  return (
    <div className="hx-trend">
      <div className="hx-chart-tools">
        <button type="button" className={`hx-seg ${!table ? "is-on" : ""}`} onClick={() => setTable(false)}>Chart</button>
        <button type="button" className={`hx-seg ${table ? "is-on" : ""}`} onClick={() => setTable(true)}>Table</button>
      </div>
      {table ? (
        <table className="hx-table">
          <thead><tr><th>Checked on</th><th className="hx-num">Job readiness</th></tr></thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.computed_at}><td>{longDate(p.computed_at)}</td><td className="hx-num">{Math.round(p.overall)}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={ref} className="hx-trend-plot" tabIndex={0} onKeyDown={onKey} onBlur={() => setActive(null)}
          aria-label={`Job readiness over time: ${n} checks, latest ${Math.round(last.overall)}. Use the left and right arrow keys to read each check.`}>
          {width > 0 && (
            <svg width={width} height={height} role="presentation">
              {[0, 25, 50, 75, 100].map((tick) => (
                <g key={tick}>
                  <line x1={pad.left} x2={pad.left + plotW} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? AXIS : GRID} strokeWidth={1} />
                  <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="hx-axis">{tick}</text>
                </g>
              ))}
              <line x1={pad.left} x2={pad.left + plotW} y1={y(threshold)} y2={y(threshold)} stroke="#a5b4fc" strokeWidth={1} />
              <text x={pad.left + 6} y={y(threshold) - 6} className="hx-axis hx-axis-ref">Talent pool · {threshold}</text>
              {area && <path d={area} fill={ACCENT} opacity={0.1} />}
              {n > 1 && <path d={line} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
              <circle cx={x(n - 1)} cy={y(last.overall)} r={4} fill={ACCENT} stroke="#fff" strokeWidth={2} />
              <text x={x(n - 1) + 9} y={y(last.overall)} dy="0.32em" className="hx-end-label">{Math.round(last.overall)}</text>
              {shown !== null && (
                <g>
                  <line x1={x(shown)} x2={x(shown)} y1={pad.top} y2={pad.top + plotH} stroke={AXIS} strokeWidth={1} />
                  <circle cx={x(shown)} cy={y(points[shown].overall)} r={5} fill={ACCENT} stroke="#fff" strokeWidth={2} />
                </g>
              )}
              <text x={pad.left} y={height - 8} className="hx-axis">{shortDate(points[0].computed_at)}</text>
              {n > 1 && <text x={pad.left + plotW} y={height - 8} textAnchor="end" className="hx-axis">{shortDate(last.computed_at)}</text>}
              <rect x={pad.left - 10} y={0} width={plotW + 20} height={height} fill="transparent"
                onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} />
            </svg>
          )}
          {shown !== null && width > 0 && (
            <div className="hx-tip" style={{ left: Math.min(Math.max(x(shown), 70), width - 70), top: y(points[shown].overall) - 12 }} role="status">
              <strong>{Math.round(points[shown].overall)}</strong>
              <span>{longDate(points[shown].computed_at)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Counts in ordered buckets as thin columns, the count on each cap; hovering lifts the column. */
export function ColumnChart({ rows, unit }: { rows: { label: string; count: number }[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="hx-cols" role="list" aria-label={`${unit} by readiness score`}>
      {rows.map((row, i) => (
        <div key={row.label} className={`hx-col ${hover === i ? "is-on" : ""}`} role="listitem" tabIndex={0}
          onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
          aria-label={`${row.label}: ${row.count} ${unit}`}>
          <div className="hx-col-plot">
            <b>{row.count}</b>
            <span style={{ height: `${row.count ? Math.max(4, (row.count / max) * 100) : 0}%` }} />
          </div>
          <small>{row.label}</small>
        </div>
      ))}
    </div>
  );
}

/** Ranked horizontal bars, one hue, the figure at each tip. */
export function RankedBars({ rows }: { rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="hx-dim">Nothing to show yet.</p>;
  return (
    <ul className="hx-bars">
      {rows.map((row) => (
        <li key={row.label} title={`${row.label}: ${row.count}`}>
          <span className="hx-bar-label">{row.label}</span>
          <span className="hx-bar-track"><span style={{ width: `${(row.count / max) * 100}%` }} /><b>{row.count}</b></span>
        </li>
      ))}
    </ul>
  );
}
