import { useEffect, useId, useState } from "react";
import { api } from "../api";
import { f2, big, pc, nx } from "../util";
import { Card, KV, Table, Tile } from "./charts";
import Speedo from "./Gauge";

const RC = { "STRONG BUY": "#4ade80", BUY: "#4ade80", NEUTRAL: "#f5a524", SELL: "#f97316", "STRONG SELL": "#e5484d" };
const title = (s) => s.charAt(0) + s.slice(1).toLowerCase().replace(/ (\w)/, (m, c) => " " + c.toUpperCase());
const counts = (t) => `${t.buy} Buy • ${t.neu} Neutral • ${t.sell} Sell`;
const sigText = (s) => (s > 0 ? "Buy" : s < 0 ? "Sell" : "Neutral");

const Verdict = ({ label, t, name, size, extra }) => (
  <div className="verdict">
    <Speedo score={t.score} color={RC[t.rating]} size={size} />
    <div className="rk">{name}</div><div className="rt" style={{ color: RC[t.rating] }}>{label}</div>
    <div>{counts(t)}</div>{extra}
    <span className="pillc">Confidence: {t.confidence.toFixed(1)}%</span>
  </div>
);

const Pill = ({ children, color }) => <span className="pillx" style={{ color, borderColor: color }}>{children}</span>;
const SigTable = ({ sigs }) => (
  <details style={{ marginTop: 12 }}><summary className="mut sm" style={{ cursor: "pointer" }}>Signal details ({sigs.length})</summary>
    <Table head={["Value", "Signal"]} rows={sigs.map((s) => [s.name, [s.value == null ? "—" : nx(s.value, 2), <b key="s" style={{ color: s.signal > 0 ? "var(--up)" : s.signal < 0 ? "var(--dn)" : "var(--wr)" }}>{sigText(s.signal)}</b>]])} /></details>
);

function Overview({ t }) {
  const o = t.overall, cr = t.cross, vt = t.volume_trend, rs = t.rsi, val = t.valuation;
  const vc = { UNDERVALUED: "var(--up)", OVERVALUED: "var(--dn)", "FAIRLY VALUED": "var(--wr)" }[val.tag] || "var(--mut)";
  return (
    <div className="dgrid3 ov3">
      <div className="dcol">
      <Card title="" span>
        <Verdict name="SENTIMENT RATING" label={o.rating} t={o} size={290}
          extra={<div className="sm mut">{Math.round(o.pct.buy)}% Buy • {Math.round(o.pct.neu)}% Neutral • {Math.round(o.pct.sell)}% Sell • {o.total} signals</div>} />
        <div className="split2">
          <div className="mini"><div className="rk">MA RATING</div><Speedo score={t.ma.score} color={RC[t.ma.rating]} size={130} />
            <b style={{ color: RC[t.ma.rating] }}>{title(t.ma.rating)}</b><div className="sm mut">{t.ma.buy} Buy • {t.ma.neu} Neu • {t.ma.sell} Sell</div></div>
          <div className="mini"><div className="rk">OSCILLATOR</div><Speedo score={t.osc.score} color={RC[t.osc.rating]} size={130} />
            <b style={{ color: RC[t.osc.rating] }}>{title(t.osc.rating)}</b><div className="sm mut">{t.osc.buy} Buy • {t.osc.neu} Neu • {t.osc.sell} Sell</div></div>
        </div>
      </Card>
      </div>
      <div className="dcol">
      <Card title="" span>
        <div className="row" style={{ alignItems: "center" }}><span className="rk" style={{ margin: 0 }}>VALUATION & ANALYSIS</span><span title={val.detail}><Pill color={vc}>{val.tag}</Pill></span></div>
        {val.tag === "N/A" && <div className="sm mut" style={{ marginTop: 8 }}>{val.detail}</div>}
      </Card>
      <Card title="">
        <div className="row"><span className="rk" style={{ margin: 0 }}>MA SIGNALS</span>
          <span className="ico" style={{ background: cr.state === "death" ? "rgba(229,72,77,.18)" : "rgba(74,222,128,.15)", color: cr.state === "death" ? "var(--dn)" : "var(--up)" }}>{cr.state === "death" ? "✖" : "✔"}</span></div>
        {cr.state ? <>
          <div className="rt" style={{ fontSize: 22, textAlign: "left", color: cr.state === "death" ? "var(--dn)" : "var(--up)" }}>{cr.state === "death" ? "Death Cross" : "Golden Cross"}</div>
          <div className="sm mut">50 SMA {cr.state === "death" ? "below" : "above"} 200 SMA • <span style={{ color: cr.state === "death" ? "var(--dn)" : "var(--up)" }}>{cr.state === "death" ? "Bearish" : "Bullish"} trend</span></div>
          {cr.event_days_ago != null && <div className="sm wr" style={{ marginTop: 4 }}>New crossover {cr.event_days_ago === 0 ? "today" : `${cr.event_days_ago} session(s) ago`}</div>}</>
          : <div className="sm mut" style={{ marginTop: 10 }}>Needs 200 sessions of history ({t.bars} stored).</div>}
      </Card>
      <Card title="">
        <div className="row"><span className="rk" style={{ margin: 0 }}>VOLUME ACTIVITY</span><span className="ico" style={{ background: "rgba(34,181,155,.16)", color: "var(--up)" }}>↗</span></div>
        <div className="tv" style={{ marginTop: 14 }}>{t.volume_surge_pct == null ? "—" : pc(t.volume_surge_pct, 1)}</div>
        <div className="sm mut">Turnover surge ratio</div>
      </Card>
      </div>
      <div className="dcol">
      <Card title="" span>
        <div className="row" style={{ alignItems: "center" }}><span className="rk" style={{ margin: 0 }}>6M VOLUME TREND</span>
          {vt && vt.pct != null && <Pill color={vt.pct < 0 ? "var(--dn)" : "var(--up)"}>{vt.pct < 0 ? "▼ DOWNWARD" : "▲ UPWARD"} ({vt.pct.toFixed(1)}%)</Pill>}</div>
        {vt ? <>
          <div className="row" style={{ marginTop: 10 }}><div><div className="k">CURRENT 6M VOLUME</div><div className="tv">{big(vt.current)}</div></div>
            <div style={{ textAlign: "right" }}><div className="k">PREVIOUS 6M VOLUME</div><div className="tv" style={{ color: "var(--mut)" }}>{big(vt.previous)}</div></div></div>
          <div className="trk2" style={{ height: 8, marginTop: 10 }}><i style={{ width: Math.min(100, (vt.current / vt.previous) * 100) + "%", background: vt.pct < 0 ? "var(--dn)" : "var(--up)" }} /></div></>
          : <div className="sm mut" style={{ marginTop: 10 }}>Needs 252 sessions of history ({t.bars} stored).</div>}
      </Card>
      <Card title="" span>
        <div className="row" style={{ alignItems: "center" }}><span className="rk" style={{ margin: 0 }}>RELATIVE STRENGTH INDEX</span>
          {rs.status && <Pill color={rs.status === "OVERSOLD" ? "var(--up)" : rs.status === "OVERBOUGHT" ? "var(--dn)" : "var(--wr)"}>{rs.status}</Pill>}</div>
        <div style={{ margin: "8px 0 12px" }}><span className="tv">{rs.value == null ? "—" : rs.value.toFixed(1)}</span> <span className="mut">RSI ({rs.period})</span></div>
        <div className="rsi"><i style={{ width: (rs.value || 0) + "%" }} /><b style={{ left: "30%" }} /><b style={{ left: "70%" }} /></div>
        <div className="row sm mut" style={{ marginTop: 6 }}><span>OVERSOLD 30</span><span>NEUTRAL</span><span>OVERBOUGHT 70</span></div>
      </Card>
      </div>
    </div>
  );
}

function Averages({ t }) {
  const b = t.bollinger, w = t.windows, col = ["#a3e635", "#ffa524", "#ff4d4d"];
  const items = [["PRICE", t.price, "#fff", true], ...w.map((p, i) => [`SMA${p}`, t.sma[p], col[i]])].filter((x) => x[1] != null);
  items.sort((a, b2) => a[1] - b2[1]);
  const lo = items[0][1], hi = items[items.length - 1][1], GAP = 17;
  const xs = items.map((x) => (hi > lo ? 7 + ((x[1] - lo) / (hi - lo)) * 86 : 50));
  for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + GAP);   // keep labels apart on one row
  for (let i = xs.length - 1; i >= 0; i--) xs[i] = Math.min(xs[i], 93 - (xs.length - 1 - i) * GAP);
  const ma = t.ma;
  return (
    <div className="cards">
      <Card title="" span><Verdict name="MOVING AVERAGES RATING" label={ma.rating} t={ma} size={260} /></Card>
      <Card title="">
        <div className="row" style={{ alignItems: "center" }}><span className="rk" style={{ margin: 0 }}>BOLLINGER BANDS CHANNEL</span>{b && <span className="pillg">{Math.round(b.pos_pct)}% Range</span>}</div>
        <div style={{ fontWeight: 600, margin: "8px 0 14px" }}>Price Position in Band</div>
        {b ? <>
          <div className="bbt"><b style={{ left: "50%" }} /><i style={{ left: Math.max(2, Math.min(98, b.pos_pct)) + "%" }} /></div>
          <div className="row sm" style={{ marginTop: 10 }}>
            <div><div className="k">LOWER BAND</div><b className="up">Rs. {f2(b.lower)}</b></div>
            <div style={{ textAlign: "center" }}><div className="k">BASIS LINE</div><b>Rs. {f2(b.basis)}</b></div>
            <div style={{ textAlign: "right" }}><div className="k">UPPER BAND</div><b className="dn">Rs. {f2(b.upper)}</b></div></div>
          <div className="sm mut" style={{ marginTop: 6 }}>Bollinger ({b.period}, 2σ)</div></> : <div className="sm mut">Needs more price history.</div>}
      </Card>
      <Card title="">
        <div className="rk">MOVING AVERAGES ALIGNMENT</div>
        <div className="align">
          <div className="axis" />
          {items.map(([n, v, c, p], i) => (
            <div key={n} className="al" style={{ left: xs[i] + "%" }}>
              <span className="av" style={{ color: c === "#fff" ? "var(--tx)" : c }}>{nx(v, 1)}</span>
              <i style={{ background: p ? "var(--tx)" : c, borderColor: p ? "var(--ac)" : "transparent", width: p ? 24 : 20, height: p ? 24 : 20 }} />
              <span className="an">{n}</span></div>))}
        </div>
      </Card>
      <Card title="" span>
        <div className="grid2">
          {w.map((p, i) => <Tile key={p} k={`SMA${p}`} v={<span style={{ color: i === 0 ? "#a3e635" : "inherit" }}>{t.sma[p] == null ? "—" : `Rs. ${f2(t.sma[p])}`}</span>} />)}
          <Tile k="VWAP" v={<span style={{ color: "#4ea1ff" }}>{t.vwap == null ? "—" : `Rs. ${f2(t.vwap)}`}</span>} />
        </div>
        <SigTable sigs={ma.signals} />
      </Card>
    </div>
  );
}

function Oscillators({ t }) {
  const o = t.osc, m = t.macd, q = t.quick, mx = Math.max(Math.abs(m.macd), Math.abs(m.signal), Math.abs(m.hist), 1e-9), hp = (m.hist / mx) * 40;
  return (
    <div className="cards">
      <Card title="" span><Verdict name="OSCILLATORS RATING" label={o.rating} t={o} size={260} /></Card>
      <Card title="" span>
        <div className="row" style={{ alignItems: "center" }}><div><div className="rk" style={{ margin: 0 }}>MACD OSCILLATOR</div><div style={{ fontWeight: 600, marginTop: 6 }}>Trend Strength Gauge</div></div>
          <Pill color={m.hist < 0 ? "var(--dn)" : "var(--up)"}>{m.status}</Pill></div>
        <div className="cols3" style={{ marginTop: 12 }}>
          <Tile k="MACD LINE" v={<span className={m.macd >= 0 ? "up" : "dn"}>{nx(m.macd, 3)}</span>} />
          <Tile k="SIGNAL LINE" v={nx(m.signal, 3)} />
          <Tile k="HISTOGRAM" v={<span className={m.hist >= 0 ? "up" : "dn"}>{nx(m.hist, 3)}</span>} /></div>
        <div className="macdt"><b /><i style={{ left: hp < 0 ? 50 + hp + "%" : "50%", width: Math.abs(hp) + "%", background: m.hist < 0 ? "var(--dn)" : "var(--up)" }} /></div>
      </Card>
      <Card title="" span>
        <div className="grid2">
          <Tile k="ATR (VOLATILITY)" v={q.atr == null ? "—" : nx(q.atr)} /><Tile k="BETA (MARKET CORR)" v={q.beta == null ? "—" : nx(q.beta)} />
          <Tile k="P/E RATIO" v={q.pe == null ? "N/A" : nx(q.pe)} /><Tile k="P/B RATIO" v={q.pb == null ? "N/A" : nx(q.pb)} />
          <Tile k="EPS" v={q.eps == null ? "N/A" : nx(q.eps)} /><Tile k="DIV YIELD" v={q.div_yield == null ? "N/A" : <span className="up">{pc(q.div_yield, 2)}</span>} /></div>
        <SigTable sigs={o.signals} />
      </Card>
    </div>
  );
}

export default function Technicals({ d }) {
  const [tf, setTf] = useState("1M"), [view, setView] = useState("Overview"), [t, setT] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => {
    let live = true; setErr("");
    api(`/companies/${d.sym}/technicals?tf=${tf}`).then((r) => live && setT(r), (e) => live && setErr(e.message));
    return () => { live = false; };
  }, [d.sym, tf]);
  useEffect(() => { setT(undefined); }, [d.sym]);
  return (<>
    <Card title="Technical Analysis" sub="Momentum & trend indicators" right={<div className="tfp">{["Day", "1M", "6M", "1Y"].map((x) => <button key={x} className={x === tf ? "on" : ""} onClick={() => setTf(x)}>{x}</button>)}</div>}>
      <div className="seg" style={{ maxWidth: "none", marginBottom: 0 }}>{["Overview", "Averages", "Oscillators"].map((s) => <button key={s} className={view === s ? "on" : ""} onClick={() => setView(s)}>{s}</button>)}</div>
    </Card>
    {err && <div className="warn">{err}</div>}
    {t === undefined && !err ? <div className="mut">Calculating…</div> : t && t.enough === false ?
      <div className="warn row" style={{ alignItems: "center" }}><span>Price history is still loading automatically ({t.bars} of {t.need} sessions needed for Technicals).</span></div> : t && <>
      {view === "Overview" ? <Overview t={t} /> : view === "Averages" ? <Averages t={t} /> : <Oscillators t={t} />}</>}
  </>);
}
export { Overview, Averages, Oscillators };
