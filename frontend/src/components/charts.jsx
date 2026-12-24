import { useEffect, useState } from "react";
import { api } from "../api";
import { f2, big, hm } from "../util";

export const C = { blue: "#2f7bf6", teal: "#22b59b", orange: "#ffa524", pink: "#ff4d8b", cyan: "#22c5e0", red: "#e5484d", green: "#4ade80" };

export const Card = ({ title, sub, right, span, children }) => (
  <section className={"card" + (span ? " span" : "")}>
    <div className="row" style={{ alignItems: "flex-start", marginBottom: 10 }}>
      <div><h4>{title}</h4>{sub && <div className="k">{sub}</div>}</div>{right}
    </div>
    {children}
  </section>
);
export const Toggle = ({ value, options, onChange }) => (
  <div className="tog">{options.map((o) => <button key={o} className={o === value ? "on" : ""} onClick={() => onChange(o)}>{o}</button>)}</div>
);
export const KV = ({ k, v, c }) => <div className="kvr"><span className="mut">{k}</span><b className={c || ""}>{v}</b></div>;
export const Tile = ({ k, v, sub, c }) => <div className="tile"><div className="k">{k}</div><div className="tv">{v}</div>{sub && <div className={"sm " + (c || "mut")}>{sub}</div>}</div>;
export const Legend = ({ items }) => <div className="leg">{items.map(([n, c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}</div>;
export const Table = ({ head, rows }) => (
  <div className="ov"><table className="ft"><thead><tr><th>LINE ITEM</th>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(([k, vals]) => <tr key={k}><td>{k}</td>{vals.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
);

/* Generic bar/line chart with a left and an optional right axis. series: {name,color,type,axis,values} */
export function Chart({ labels, series, h = 230, f0 = big, f1 = big }) {
  const W = 600, L = 50, R = series.some((s) => s.axis === 1) ? 50 : 12, T = 10, B = 26, iw = W - L - R, ih = h - T - B, n = labels.length;
  const ext = (a) => {
    const v = series.filter((s) => (s.axis || 0) === a).flatMap((s) => s.values).filter((x) => x != null);
    if (!v.length) return null;
    let mn = Math.min(0, ...v), mx = Math.max(0, ...v);
    if (mx === mn) mx = mn + 1;
    const p = (mx - mn) * .08;
    return [mn < 0 ? mn - p : 0, mx + p];
  };
  const E = [ext(0), ext(1)];
  const y = (a, v) => T + ih - ((v - E[a][0]) / (E[a][1] - E[a][0])) * ih;
  const bars = series.filter((s) => s.type === "bar"), bw = iw / n, gw = bw * .7, w1 = bars.length ? gw / bars.length : 0, cx = (i) => L + bw * (i + .5);
  const ticks = (a) => (E[a] ? [0, 1, 2, 3, 4].map((i) => E[a][0] + ((E[a][1] - E[a][0]) * i) / 4) : []);
  return (<>
    <svg viewBox={`0 0 ${W} ${h}`}>
      {ticks(0).map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={y(0, t)} y2={y(0, t)} stroke="var(--bd)" strokeDasharray="3 4" />
        <text x={L - 6} y={y(0, t) + 3} textAnchor="end" fontSize="10" fill="var(--mut)">{f0(t)}</text></g>)}
      {ticks(1).map((t, i) => <text key={i} x={W - R + 6} y={y(1, t) + 3} fontSize="10" fill="var(--mut)">{f1(t)}</text>)}
      {labels.map((l, i) => <text key={i} x={cx(i)} y={h - 8} textAnchor="middle" fontSize="11" fill="var(--mut)">{l}</text>)}
      {bars.map((s, bi) => s.values.map((v, i) => {
        if (v == null) return null;
        const a = s.axis || 0, y0 = y(a, 0), yv = y(a, v);
        return <rect key={s.name + i} x={cx(i) - gw / 2 + bi * w1} width={Math.max(1, w1 - 2)} y={Math.min(y0, yv)} height={Math.abs(y0 - yv)} fill={s.color} rx="2" />;
      }))}
      {series.filter((s) => s.type === "line").map((s) => {
        const a = s.axis || 0, segs = [], cur = [];
        s.values.forEach((v, i) => (v == null ? (cur.length && segs.push([...cur]), (cur.length = 0)) : cur.push([cx(i), y(a, v)])));
        cur.length && segs.push(cur);
        return <g key={s.name}>{segs.map((sg, k) => <polyline key={k} points={sg.map((p) => p.join(",")).join(" ")} fill="none" stroke={s.color} strokeWidth="2.2" />)}
          {segs.flat().map((p, k) => <circle key={k} cx={p[0]} cy={p[1]} r="3" fill="var(--card)" stroke={s.color} strokeWidth="2" />)}</g>;
      })}
    </svg>
    <Legend items={series.map((s) => [s.name, s.color])} />
  </>);
}

export function Donut({ parts, center, sub, size = 190, th = 22 }) {
  const r = (size - th) / 2, c = 2 * Math.PI * r, tot = parts.reduce((s, p) => s + p.v, 0) || 1;
  let off = 0;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} style={{ maxWidth: size, margin: "4px auto", display: "block" }}>
      {parts.map((p, i) => {
        const len = (p.v / tot) * c, el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={th}
          strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
        off += len; return el;
      })}
      {sub && <text x="50%" y="44%" textAnchor="middle" fontSize="10" fill="var(--mut)" letterSpacing="1">{sub}</text>}
      <text x="50%" y={sub ? "56%" : "54%"} textAnchor="middle" fontSize="18" fontWeight="700" fill="var(--tx)">{center}</text>
    </svg>
  );
}

const BAND = ["#1f9d63", "#7cb518", "#c9a227", "#d2822d", "#d2552d", "#c0392b"];
export const bandColor = (v, max, reverse) => (reverse ? [...BAND].reverse() : BAND)[Math.min(5, Math.floor(Math.max(0, Math.min(1, v / max)) * 6))];
export function Band({ value, max, reverse, unit = "" }) {
  const cols = reverse ? [...BAND].reverse() : BAND, p = value == null ? 0 : Math.max(0, Math.min(1, value / max));
  return (<div style={{ margin: "10px 0 4px" }}>
    <div className="band">{cols.map((c, i) => <i key={i} style={{ background: c }} />)}{value != null && <b style={{ left: p * 100 + "%", borderColor: bandColor(value, max, reverse) }} />}</div>
    <div className="row sm mut"><span>0</span><span>{max}{unit}</span></div></div>);
}

export function RangeRow({ label, lo, hi, v }) {
  if (lo == null || hi == null) return null;
  const p = Math.max(0, Math.min(100, ((v - lo) / ((hi - lo) || 1)) * 100));
  return (<div className="rr">
    <div className="row" style={{ alignItems: "center" }}><b className="mut sm">{label}</b><span className="pillg">{p.toFixed(0)}% of range</span><b>Rs. {f2(v)}</b></div>
    <div className="trk"><i style={{ left: p + "%" }} /></div>
    <div className="row sm mut"><span>Rs. {f2(lo)}</span><span>Rs. {f2(hi)}</span></div></div>);
}

export function Intraday({ sym, prev }) {
  const [t, setT] = useState(null), [err, setErr] = useState("");
  useEffect(() => { setT(null); setErr(""); api(`/companies/${sym}/intraday`).then((r) => setT(r.ticks), (e) => setErr(e.message)); }, [sym]);
  if (err) return <div className="mut sm">{err}. Showing previous close Rs. {f2(prev)} only.</div>;
  if (!t) return <div className="mut sm">Loading intraday…</div>;
  if (t.length < 2) return <div className="mut sm">No trades yet today.</div>;
  const W = 600, H = 170, x0 = t[0].t, x1 = t[t.length - 1].t, ps = t.map((z) => z.p), mn = Math.min(prev, ...ps), mx = Math.max(prev, ...ps), pad = (mx - mn || 1) * .1;
  const X = (ms) => ((ms - x0) / ((x1 - x0) || 1)) * W, Y = (p) => H - ((p - (mn - pad)) / (mx - mn + 2 * pad)) * H;
  const pts = t.map((z) => X(z.t) + "," + Y(z.p)).join(" "), y0 = Y(prev), area = `M0,${y0} L${pts.replace(/ /g, " L")} L${W},${y0} Z`;
  return (<>
    <svg viewBox={`0 0 ${W} ${H}`}>
      <defs><clipPath id="cu"><rect x="0" y="0" width={W} height={y0} /></clipPath><clipPath id="cd"><rect x="0" y={y0} width={W} height={Math.max(0, H - y0)} /></clipPath></defs>
      <path d={area} fill="rgba(74,222,128,.18)" clipPath="url(#cu)" /><path d={area} fill="rgba(229,72,77,.14)" clipPath="url(#cd)" />
      <polyline points={pts} fill="none" stroke={C.green} strokeWidth="1.8" clipPath="url(#cu)" /><polyline points={pts} fill="none" stroke={C.red} strokeWidth="1.8" clipPath="url(#cd)" />
      <line x1="0" x2={W} y1={y0} y2={y0} stroke="var(--mut)" strokeDasharray="3 4" /><text x="4" y={y0 - 4} fontSize="11" fill="var(--mut)">Prev close Rs. {f2(prev)}</text>
    </svg>
    <div className="row sm mut"><span>Start: {hm(x0)}</span><span>Last traded: {hm(x1)}</span></div></>);
}

export function Waterfall({ mcap, debt, minority, cash, ev }) {
  const W = 600, H = 230, T = 28, B = 8, top = mcap + debt + minority, Y = (v) => T + (H - T - B) * (1 - v / top), bw = 120, xs = [50, 240, 430];
  const stack = [[0, mcap, C.teal], [mcap, mcap + debt, C.orange], [mcap + debt, top, C.cyan]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`}>
      {stack.map(([a, b, c], i) => <rect key={i} x={xs[0]} width={bw} y={Y(b)} height={Math.max(1, Y(a) - Y(b))} fill={c} />)}
      <rect x={xs[1]} width={bw} y={Y(top)} height={Math.max(1, Y(top - cash) - Y(top))} fill={C.pink} />
      <rect x={xs[2]} width={bw} y={Y(ev)} height={Math.max(1, Y(0) - Y(ev))} fill={C.blue} />
      <line x1={xs[0] + bw} x2={xs[1]} y1={Y(top)} y2={Y(top)} stroke="var(--mut)" strokeDasharray="3 3" />
      <line x1={xs[1] + bw} x2={xs[2]} y1={Y(top - cash)} y2={Y(top - cash)} stroke="var(--mut)" strokeDasharray="3 3" />
      {[[xs[0], top, top], [xs[1], top, cash], [xs[2], ev, ev]].map(([x, yv, v], i) => <text key={i} x={x + bw / 2} y={Y(yv) - 6} textAnchor="middle" fontSize="11" fill="var(--mut)">{big(v)}</text>)}
      <line x1="30" x2={W - 10} y1={Y(0)} y2={Y(0)} stroke="var(--bd)" />
    </svg>
  );
}
