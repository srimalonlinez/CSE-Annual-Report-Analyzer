import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Customized, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";
import { f2, nx, sg } from "../util";
import { Card, Tile } from "./charts";
import { FanChart } from "./Forecast";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const C = { min: "#ff5470", avg: "#2f6df6", max: "#4ade80" };
const NAME = { min: "Min", avg: "Avg", max: "Max" };

const tick = (dates) => (m) => {
  const d = dates[m];
  if (!d) return "";
  const [y, mo] = d.split("-").map(Number);
  return m === 6 ? String(y) : MON[mo - 1].toUpperCase();
};

// Endpoint pills ("Max +x%" + price) placed beside the last point, pushed apart so they never overlap.
function EndLabels({ yAxisMap, xAxisMap, data, pct }) {
  const ys = Object.values(yAxisMap)[0]?.scale, xs = Object.values(xAxisMap)[0]?.scale;
  if (!ys || !xs) return null;
  const last = data[data.length - 1], x = xs(12) + 52, GAP = 36;
  const items = ["max", "avg", "min"].map((k) => ({ k, y: ys(last[k]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + GAP);
  return <g>{items.map(({ k, y }) => (
    <g key={k} transform={`translate(${x},${y})`}>
      <text y="-3" fontSize="11" fontWeight="700" fill={C[k]}>{NAME[k]} {sg(pct[k])}</text>
      <text y="11" fontSize="10" fill="var(--mut)">{nx(last[k])}</text>
    </g>))}</g>;
}

const Tip = ({ active, payload, label, fmt }) => active && payload?.length ? (
  <div style={{ background: "var(--card)", border: "1px solid var(--bd)", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}>
    <div className="mut">{fmt(label)}</div>
    {["max", "avg", "min"].map((k) => { const p = payload.find((q) => q.dataKey === k); return p && <div key={k} style={{ color: C[k] }}>{NAME[k]}: <b>{nx(p.value)}</b></div>; })}
  </div>) : null;

export function AiForecastView({ data, sym = "ai" }) {
  const rows = useMemo(() => data.dates.map((dt, m) => ({ m, dt, min: data.min_path[m], avg: data.avg_path[m], max: data.max_path[m] })), [data]);
  const label = tick(data.dates), p = data.pct, mdl = data.model || {};
  const full = (m) => { const d = data.dates[Math.round(m)]; if (!d) return ""; const [y, mo, dd] = d.split("-").map(Number); return `${MON[mo - 1]} ${dd}, ${y}`; };
  const cone = { sym: "ai" + sym, price: data.current_price, start: data.dates[0], est: { min: data.min_path[12], avg: data.avg_path[12], max: data.max_path[12], min_pct: p.min, avg_pct: p.avg, max_pct: p.max } };
  const pill = (c) => ({ color: c, borderColor: c });
  const cc = (n) => (n >= 0 ? "up" : "dn");
  return (<div style={{ maxWidth: 760, margin: "0 auto" }}>
    <div className="warn" role="note"><b>AI estimates, not predictions or financial advice.</b> A {mdl.name || "machine-learning"} model trained on this stock's own past price history ({mdl.train_rows ?? "–"} sessions) simulates {mdl.paths ?? "–"} possible 12-month paths. Min / Max are the 10th / 90th percentile and Avg is the mean. The model cannot know about earnings, news or market shocks, and past patterns may not repeat.</div>
    <Card title="Price Forecast" sub="12-Month Outlook · AI model" right={<span className="pillx" style={pill(p.avg >= 0 ? "#1fa88b" : "#d6314a")}>{sg(p.avg)} avg</span>}>
      <div className="sub" style={{ padding: "10px 8px 12px" }}>
        <FanChart f={cone} />
        <div style={{ textAlign: "center", marginTop: 6 }}><span className="pillc">1Y FORECAST</span></div>
      </div>
    </Card>
    <div className="cols3" style={{ margin: "12px 0" }}>
      {[["MIN ESTIMATE", data.min_path[12], p.min], ["AVG ESTIMATE", data.avg_path[12], p.avg], ["MAX ESTIMATE", data.max_path[12], p.max]].map(([k, v, q]) =>
        <Tile key={k} k={k} v={<span className={cc(q)}>Rs. {f2(v)}</span>} sub={sg(q)} c={cc(q)} />)}
    </div>
    <Card title="Month-by-Month Path" sub={`AI model · monthly Min / Avg / Max from ${nx(data.current_price)} on ${full(0)}`}>
      <div style={{ width: "100%", maxWidth: 520, height: 260, margin: "0 auto" }}>
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 14, right: 118, bottom: 4, left: 10 }}>
            <CartesianGrid stroke="var(--bd)" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="m" type="number" domain={[0, 12]} ticks={[0, 3, 6, 9, 12]} interval={0} tickFormatter={label} tick={{ fill: "var(--mut)", fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis orientation="right" domain={["auto", "auto"]} tickCount={5} tickFormatter={(v) => v.toFixed(2)} tick={{ fill: "var(--mut)", fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
            <Tooltip content={<Tip fmt={full} />} cursor={{ stroke: "var(--mut)", strokeDasharray: "1 3" }} />
            <Line dataKey="max" stroke={C.max} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            <Line dataKey="avg" stroke={C.avg} strokeWidth={2.4} dot={false} isAnimationActive={false} />
            <Line dataKey="min" stroke={C.min} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            <ReferenceDot x={0} y={data.current_price} r={4} fill={C.avg} stroke="var(--card)" strokeWidth={2} />
            <Customized component={(pr) => <EndLabels {...pr} data={rows} pct={p} />} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  </div>);
}

export default function AiForecast({ d, rf }) {
  const [f, setF] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => { setF(undefined); }, [d.sym]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api(`/companies/${d.sym}/ai-forecast?rf=${rf}`).then((r) => live && (setF(r), setErr("")), (e) => live && setErr(e.message));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [d.sym, rf]);
  if (err) return <div className="warn">{err}</div>;
  if (!f) return <div className="mut">Training model…</div>;
  if (f.enough === false) return <div className="warn row" style={{ alignItems: "center" }}><span>Not enough price history for the AI model yet ({f.bars} of {f.need} sessions needed).</span></div>;
  return (<>
    <AiForecastView data={f} sym={d.sym} />
  </>);
}
