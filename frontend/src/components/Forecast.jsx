import { Suspense, lazy, useEffect, useState } from "react";
import { api } from "../api";
import { f2, nx, pc, sg } from "../util";
const AiForecast = lazy(() => import("./AiForecast"));
import { Card, Tile, Toggle } from "./charts";

const G = "#1fa88b", R = "#d6314a", B = "#2f6df6", UP = "var(--up)", DN = "var(--dn)";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const Pill = ({ children, color }) => <span className="pillx" style={{ color, borderColor: color }}>{children}</span>;
const cls = (n) => (n >= 0 ? "up" : "dn");

export function FanChart({ f }) {
  // Straight dashed fan from today's price to the 12-month Min / Avg / Max estimates.
  const W = 340, H = 205, x0 = 22, x1 = 242, top = 30, bot = 18, price = f.price, e = f.est;
  const lo0 = Math.min(price, e.min, e.avg, e.max), hi0 = Math.max(price, e.min, e.avg, e.max), pad = (hi0 - lo0) * 0.25 || 1, lo = lo0 - pad, hi = hi0 + pad;
  const Y = (v) => top + (H - top - bot) * (1 - (v - lo) / (hi - lo));
  const [sy, sm, sd] = f.start.split("-").map(Number);
  const at = (m) => new Date(Date.UTC(sy, sm - 1 + m, sd));
  const xl = [0, 3, 6, 9, 12].map((m) => (m === 6 ? String(at(m).getUTCFullYear()) : MON[at(m).getUTCMonth()].toUpperCase()));
  const avgC = e.avg_pct >= 0 ? G : R, y0 = Y(price), dm = `${MON[sm - 1]} ${sd}, ${String(sy).slice(2)}`;
  const id = "fan" + (f.sym || "x");
  const pills = [{ y: Y(e.max), lab: `Max ${sg(e.max_pct)}`, val: nx(e.max), c: G, vf: "#0f5a4e" }, { y: Y(e.avg), lab: `Avg ${sg(e.avg_pct)}`, val: nx(e.avg), c: avgC, vf: e.avg_pct >= 0 ? "#0f5a4e" : "#7a1d2e" },
    { y: Y(e.min), lab: `Min ${sg(e.min_pct)}`, val: nx(e.min), c: R, vf: "#7a1d2e" }, { y: y0, lab: "Current", val: nx(price), c: B, vf: "#1e3a8a" }]; // Current drawn last, on top
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="12-month price forecast" style={{ maxWidth: 460, margin: "0 auto" }}>
      <defs><linearGradient id={id} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor={G} stopOpacity=".02" /><stop offset="1" stopColor={G} stopOpacity=".3" /></linearGradient></defs>
      {[0, 1, 2, 3, 4, 5].map((i) => { const v = hi - ((hi - lo) * i) / 5; return <g key={i}><line x1="8" x2={x1} y1={Y(v)} y2={Y(v)} stroke="var(--bd)" strokeDasharray="2 4" />
        <text x={W - 6} y={Y(v) + 3} textAnchor="end" fontSize="9.5" fill="var(--mut)">{nx(v)}</text></g>; })}
      {xl.map((t, i) => <text key={i} x={x0 + ((x1 - x0) * i) / 4} y="12" textAnchor="middle" fontSize="9" fill="var(--mut)" letterSpacing=".4">{t}</text>)}
      <line x1={x1} x2={x1} y1="18" y2={H - bot + 6} stroke="var(--mut)" strokeDasharray="1 3" opacity=".6" />
      <polygon points={`${x0},${y0} ${x1},${Y(e.max)} ${x1},${Y(e.min)}`} fill={`url(#${id})`} />
      <line x1={x0} y1={y0} x2={x1} y2={Y(e.max)} stroke="#4ade80" strokeWidth="1.4" strokeDasharray="3 3" />
      <line x1={x0} y1={y0} x2={x1} y2={Y(e.avg)} stroke={avgC === G ? "#4ade80" : "#ff5470"} strokeWidth="1.4" strokeDasharray="3 3" />
      <line x1={x0} y1={y0} x2={x1} y2={Y(e.min)} stroke="#ff5470" strokeWidth="1.4" strokeDasharray="3 3" />
      <line x1={x0} y1={y0} x2={x1} y2={y0} stroke={B} strokeWidth="1.8" />
      <circle cx={x0} cy={y0} r="8" fill={B} opacity=".25" /><circle cx={x0} cy={y0} r="4.6" fill={B} stroke="#fff" strokeWidth="1.3" />
      <rect x={x0 - 14} y="20" width="58" height="32" rx="7" fill="var(--card)" stroke="var(--bd)" />
      <text x={x0 + 15} y="35" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--tx)">{nx(price)}</text>
      <text x={x0 + 15} y="46" textAnchor="middle" fontSize="7.5" fill="var(--mut)">{dm}</text>
      {pills.map((p) => { const w = p.lab.length * 4.9 + 12; return (
        <g key={p.lab}><rect x={x1 - 4 - w} y={p.y - 8} width={w} height="16" rx="4" fill={p.c} /><text x={x1 - 4 - w / 2} y={p.y + 3.2} textAnchor="middle" fontSize="8.6" fontWeight="700" fill="#fff">{p.lab}</text>
          <rect x={x1 + 6} y={p.y - 8} width="42" height="16" rx="4" fill={p.vf} stroke={p.c} /><text x={x1 + 27} y={p.y + 3.2} textAnchor="middle" fontSize="8.6" fontWeight="700" fill="#fff">{p.val}</text></g>); })}
    </svg>
  );
}

export function MonthTable({ f }) {
  const [sy, sm, sd] = f.start.split("-").map(Number);
  const lab = (m) => { const t = new Date(Date.UTC(sy, sm - 1 + m, sd)); return `${MON[t.getUTCMonth()]} ${String(t.getUTCFullYear()).slice(2)}`; };
  return (
    <Card title="Month-by-Month Forecast" sub="How the 12-month range builds up, one month at a time">
      <div className="ov"><table className="ft"><thead><tr><th>Month</th><th>Min (P10)</th><th>Avg</th><th>Max (P90)</th><th>Avg vs today</th></tr></thead>
        <tbody>{f.mc.filter((x) => x.m > 0).map((x) => { const p = (x.mean / f.price - 1) * 100; return (
          <tr key={x.m}><td>{x.m}M · {lab(x.m)}</td><td className="dn">{f2(x.p10)}</td><td>{f2(x.mean)}</td><td className="up">{f2(x.p90)}</td><td className={cls(p)}>{sg(p)}</td></tr>); })}</tbody></table></div>
      <div className="sm mut" style={{ marginTop: 8 }}>Each month is the 10th percentile, mean and 90th percentile of 1,000 simulated price paths after that many trading days (21 per month). The range widens with the square root of time, so later months are less certain.</div>
    </Card>
  );
}

const Sub = ({ children, label, right }) => <div className="sub">{(label || right) && <div className="row" style={{ alignItems: "center" }}><span className="rk" style={{ margin: 0 }}>{label}</span>{right}</div>}{children}</div>;
const Ph = ({ children }) => <div className="ph">{children}</div>;

export function ForecastView({ f, d }) {
  const e = f.est, sc = f.scenarios, rcol = f.risk < 34 ? UP : f.risk < 67 ? "var(--wr)" : DN;
  const vals = f.adj != null ? [f.price, f.adj, f.base] : [], vlo = Math.min(...vals), vhi = Math.max(...vals), pos = (v) => (vhi > vlo ? 6 + ((v - vlo) / (vhi - vlo)) * 88 : 50);
  const dots = f.adj != null ? [["CURRENT PRICE", f.price, "#9aa7b8"], ["RISK-ADJ", f.adj, "#4ea1ff"], ["BASE", f.base, "#f5b301"]] : [];
  const scc = { Bull: ["bull", UP], Base: ["base", "#4ea1ff"], Bear: ["bear", DN] };
  const row = (k, v, c) => <div className="arow"><span className="mut">{k}</span><b className={c || ""}>{v}</b></div>;
  return (<div style={{ maxWidth: 760, margin: "0 auto" }}>
    <Card title="Price Forecast" sub="12-Month Outlook · Statistical model" right={<Pill color={e.avg_pct >= 0 ? G : R}>{sg(e.avg_pct)} avg</Pill>}>
      <div className="sub" style={{ padding: "10px 8px 12px" }}>
        <FanChart f={{ ...f, sym: d?.sym || "x" }} />
        <div style={{ textAlign: "center", marginTop: 6 }}><span className="pillc">1Y FORECAST</span></div>
      </div>
    </Card>
    <div className="cols3" style={{ margin: "12px 0" }}>
      {[["MIN ESTIMATE", e.min, e.min_pct], ["AVG ESTIMATE", e.avg, e.avg_pct], ["MAX ESTIMATE", e.max, e.max_pct]].map(([k, v, p]) =>
        <Tile key={k} k={k} v={<span className={cls(p)}>Rs. {f2(v)}</span>} sub={sg(p)} c={cls(p)} />)}
    </div>
    <div className="sm mut" style={{ marginBottom: 14 }}>Min / Max are the 10th / 90th percentile of 1,000 simulated price paths and Avg is their mean. The simulation assumes returns average the risk-free rate, so it shows how uncertain the price is. It is not a prediction.</div>

    <MonthTable f={f} />
    <Card title="Risk Assessment & Targets" sub="Risk-adjusted valuation models" right={<Pill color={rcol}>{f.risk_label}</Pill>}>
      <Sub label="OVERALL RISK SCORE" right={<span><b style={{ fontSize: 20 }}>{f.risk}</b> <span className="mut">/ 100</span></span>}>
        <div className="rbar"><i style={{ left: f.risk + "%" }} /></div>
        <div className="row sm mut" style={{ marginTop: 6 }}><span>CONSERVATIVE</span><span>MODERATE</span><span>AGGRESSIVE</span></div>
      </Sub>
      <Sub label="VALUATION DISCOUNT PATH">
        {f.adj != null ? <>
          <div className="vpath">{dots.map(([n, v, c]) => <i key={n} style={{ left: pos(v) + "%", background: c, boxShadow: `0 0 0 4px ${c}33` }} />)}</div>
          <div className="cols3" style={{ marginTop: 14, textAlign: "center" }}>{dots.map(([n, v, c]) => <div key={n}><div className="sm mut"><i className="dot" style={{ background: c }} />{n}</div><b style={{ color: c, fontSize: 17 }}>Rs. {f2(v)}</b></div>)}</div></>
          : <Ph>Needs earnings (financial statements) to estimate intrinsic value.</Ph>}
      </Sub>
      <div className="rk" style={{ margin: "16px 0 8px" }}>PROBABILITY-WEIGHTED SCENARIO OUTLOOK</div>
      {sc ? <div className="cols3">{sc.map((s) => { const [k, c] = scc[s.n]; return (
        <div key={s.n} className={"scn " + k}><div className="rk" style={{ margin: 0 }}>{s.n.toUpperCase()} CASE</div><span className="pillc" style={{ marginTop: 8, fontSize: 11 }}>{Math.round(s.pr * 100)}% PROB</span>
          <div className="tv" style={{ margin: "8px 0 2px", fontSize: 19 }}>Rs. {f2(s.v)}</div><div className={"sm " + cls(s.pct)} style={{ fontWeight: 600 }}>{sg(s.pct)}</div>
          <div className="trk2" style={{ marginTop: 10 }}><i style={{ width: s.pr * 100 + "%", background: c }} /></div></div>); })}</div>
        : <Ph>Needs earnings (financial statements) for bull, base and bear values.</Ph>}
      <div className="sub" style={{ marginTop: 14 }}>
        <div className="rk">RISK & DOWNSIDE ANALYTICS</div>
        <div className="agrid">
          {row("Annualized Volatility", pc(f.vola * 100, 2))}{row("Max Expected Drawdown", pc(f.dd * 100, 2), "dn")}
          {row("Risk-Adjusted Return", f.adj_pct == null ? "—" : pc(f.adj_pct, 2), f.adj_pct == null ? "" : cls(f.adj_pct))}{row("Sharpe Ratio Proxy", f.sharpe == null ? "—" : nx(f.sharpe), "wr")}
        </div>
        {row("Support Level", f.support == null ? "—" : `Rs. ${f2(f.support)}`, "up")}{row("Resistance Level", f.resistance == null ? "—" : `Rs. ${f2(f.resistance)}`, "dn")}
      </div>
    </Card>
  </div>);
}

function StatisticalForecast({ d, rf: rfP, setRf: setRfP }) {
  const [rfL, setRfL] = useState(9), rf = rfP ?? rfL, setRf = setRfP ?? setRfL, [pe, setPe] = useState(null), [f, setF] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => { setPe(null); setF(undefined); }, [d.sym]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api(`/companies/${d.sym}/forecast?rf=${rf}${pe != null ? `&pe=${pe}` : ""}`).then((r) => live && (setF(r), setErr("")), (e) => live && setErr(e.message));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [d.sym, rf, pe]);
  if (err) return <div className="warn">{err}</div>;
  if (!f) return <div className="mut">Running simulation…</div>;
  if (f.enough === false) return <div className="warn row" style={{ alignItems: "center" }}><span>Price history is still loading automatically ({f.bars} of {f.need} sessions needed for forecasts).</span></div>;
  return (<>
    <ForecastView f={f} d={d} />
    <details className="sm" style={{ marginTop: 12 }}><summary className="mut" style={{ cursor: "pointer" }}>Model assumptions</summary>
      <div className="grid2" style={{ marginTop: 10 }}>
        <label className="k">Risk-free rate % (T-bill)<input type="number" value={rf} step=".5" onChange={(e) => setRf(+e.target.value)} style={{ width: "100%" }} /></label>
        <label className="k">Target P/E ({d.sec})<input type="number" value={pe ?? f.pe} step=".5" onChange={(e) => setPe(+e.target.value || null)} style={{ width: "100%" }} /></label></div>
      <p className="mut">Base value = EPS (trailing 12 months) × (1 + 5%) × target P/E. Bull / Base / Bear = EPS growth +20% / +5% / −20% with multiple ×1.10 / ×1.00 / ×0.80, weighted 30 / 45 / 25. Risk-adjusted value = base value × (1 − min(30%, volatility ÷ 4)). Risk-adjusted return = risk-adjusted value ÷ price − 1. Sharpe proxy = (risk-adjusted return − risk-free rate) ÷ volatility. Max expected drawdown = average worst peak-to-trough fall across the simulated paths. Support / resistance = nearest 1-year swing low below / swing high above the price. Risk score = 40% volatility (cap 60%) + 30% one-year max drawdown (cap 50%) + 30% illiquidity (days to exit Rs. 1M, cap 30).</p></details>
  </>);
}

export default function Forecast({ d }) {
  const [model, setModel] = useState("Statistical Model"), [rf, setRf] = useState(9);
  return (<>
    <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}><Toggle value={model} options={["Statistical Model", "AI Model"]} onChange={setModel} /></div>
    {model === "AI Model" ? <Suspense fallback={<div className="mut">Loading AI model…</div>}><AiForecast d={d} rf={rf} /></Suspense> : <StatisticalForecast d={d} rf={rf} setRf={setRf} />}
  </>);
}
