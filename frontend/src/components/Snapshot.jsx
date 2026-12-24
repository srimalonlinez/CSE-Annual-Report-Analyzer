import { useEffect, useState } from "react";
import { api } from "../api";
import { f2, big, pc, nx, xx, sg } from "../util";
import { Band, Card, C, Chart, Donut, KV, RangeRow, Table, Tile, Toggle, Waterfall, Legend, bandColor } from "./charts";

const newest = (ps, n = 5) => ps.slice(-n).reverse();
const cell = (p, k, neg, f = big) => (p[k] == null ? "—" : f(neg ? -p[k] : p[k]));
const ps = (p, k) => nx(p.ps?.[k]);

const Ph = ({ title, sub, span }) => <Card title={title} sub={sub} span={span}><div className="ph">Waiting for this company's financial statements.</div></Card>;
const CARDS_SNAP = [["Capital structure"], ["Valuation summary"], ["Valuation ratios"], ["Performance"], ["Dividends", null, true]];
const CARDS_FIN = [["Valuation snapshot", "Company multiples vs a typical CSE range", true], ["EPS trend", "Quarterly reported EPS"], ["Financial anatomy"], ["Balance sheet DNA"],
  ["ROE drivers", "DuPont: margin × turnover × leverage", true], ["Income statement", null, true], ["Balance sheet", null, true], ["Cash flow", null, true], ["Per-share metrics", null, true]];

/* ---------- Snapshot sub-tab ---------- */
function Perf({ fin }) {
  const [m, setM] = useState("Annual"), P = fin.periods[m === "Annual" ? "annual" : "quarterly"];
  return (
    <Card title="Performance" right={<Toggle value={m} options={["Annual", "Quarterly"]} onChange={setM} />}>
      {P.length ? <Chart labels={P.map((p) => p.label)} f0={(v) => pc(v, 0)}
        series={[{ name: "Revenue", color: C.blue, type: "bar", axis: 1, values: P.map((p) => p.revenue) },
          { name: "Net income", color: C.teal, type: "bar", axis: 1, values: P.map((p) => p.net_income) },
          { name: "Net margin %", color: C.orange, type: "line", axis: 0, values: P.map((p) => p.net_margin) }]} /> : <div className="mut sm">No {m.toLowerCase()} data.</div>}
    </Card>
  );
}

function ValRatios({ fin }) {
  const [m, setM] = useState("Annual"), P = fin.periods[m === "Annual" ? "annual" : "quarterly"];
  const has = P.some((p) => p.pe != null || p.pb != null);
  return (
    <Card title="Valuation ratios" right={<Toggle value={m} options={["Annual", "Quarterly"]} onChange={setM} />}>
      {has ? <Chart labels={P.map((p) => p.label)} f0={(v) => nx(v)} f1={(v) => nx(v, 1)}
        series={[{ name: "P/B (left)", color: C.blue, type: "line", axis: 0, values: P.map((p) => p.pb) },
          { name: "P/E (right)", color: C.orange, type: "line", axis: 1, values: P.map((p) => p.pe) }]} />
        : <div className="mut sm">Needs stored price history covering each period end. It fills in as history accumulates.</div>}
    </Card>
  );
}

function Dividends({ fin }) {
  const dv = fin.dividends;
  const last = dv && dv.history.length ? Math.max(...dv.history.map((h) => h.year)) : null;
  const hist = last == null ? [] : Array.from({ length: 5 }, (_, i) => last - 4 + i).map((y) => ({ year: y, dps: dv.history.find((h) => h.year === y)?.dps || 0 }));
  if (!dv) return <Card title="Dividends" span><div className="mut sm">No dividend records loaded.</div></Card>;
  return (
    <Card title="Dividends" span>
      <div className="split">
        <div>
          <b>Dividend summary</b>
          {dv.payout != null ? <Donut parts={[{ v: Math.min(dv.payout, 100), color: C.teal }, { v: dv.retained, color: "var(--bd)" }]} center={Math.round(dv.payout) + "%"} /> : <div className="sm mut" style={{ margin: "12px 0" }}>Payout ratio needs positive trailing EPS.</div>}
          <Legend items={[["Earnings retained", "var(--bd)"], ["Payout ratio (TTM)", C.teal]]} />
          <KV k="Dividend yield (TTM)" v={dv.yield == null ? "N/A" : pc(dv.yield, 2)} /><KV k="Payout ratio (TTM)" v={dv.payout == null ? "N/A" : pc(dv.payout, 2)} />
          <KV k="Last payment" v={`Rs. ${f2(dv.last_dps)}`} /><KV k="Last ex-dividend date" v={dv.last_ex || "N/A"} />{dv.last_record && <KV k="Last record date" v={dv.last_record} />}<KV k="Last payment date" v={dv.last_pay || "N/A"} />
        </div>
        <div><b>Dividend history</b>
          <Chart labels={hist.map((h) => h.year)} f0={(v) => nx(v)} series={[{ name: "Dividends per share (FY)", color: C.teal, type: "bar", values: hist.map((h) => h.dps) }]} /></div>
      </div>
    </Card>
  );
}


/* Last price + change + last 60 daily closes with a dashed previous-close line (real stored closes only) */
function PriceCard({ d }) {
  const up = (d.chg || 0) >= 0, col = up ? "var(--up)" : "var(--dn)", cs = (d.c || []).slice(-60);
  const W = 600, H = 170, prev = d.prev;
  const all = prev != null ? [...cs, prev] : cs, mn = Math.min(...all), mx = Math.max(...all);
  const X = (i) => (i / (cs.length - 1)) * W, Y = (v) => H - ((v - mn) / (mx - mn || 1)) * (H - 12) - 6;
  return (
    <section className="card span">
      <div className="pc-head">
        <div><div className="k">Last traded price</div><div className="big">Rs. {f2(d.last)}</div></div>
        {d.last != null && <div className="v" style={{ color: col }}>{up ? "▲" : "▼"} {f2(Math.abs(d.chg))} ({sg(d.chgP)})</div>}
      </div>
      {cs.length > 1 ? <>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="pc-svg">
          <polyline fill="none" stroke="var(--ac)" strokeWidth="2" vectorEffect="non-scaling-stroke" points={cs.map((v, i) => X(i) + "," + Y(v)).join(" ")} />
          {prev != null && <line x1="0" x2={W} y1={Y(prev)} y2={Y(prev)} stroke="var(--mut)" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="k sm">Last {cs.length} sessions (daily closes) · dashed line = previous close Rs. {f2(prev)}</div></>
        : <div className="k sm" style={{ marginTop: 8 }}>Previous close Rs. {f2(prev)}. The chart appears once daily history is stored.</div>}
    </section>
  );
}

function MarketSide({ d, fin }) {
  const have = fin && fin.available, cap = have ? fin.capital : null, vs = have ? fin.val_summary : null;
  const parts = vs && vs.mcap ? [["Market Cap", vs.mcap, C.blue], ["Revenue", vs.revenue, C.teal], ["Net income", vs.net_income, C.cyan]] : null;
  const tot = parts ? parts.reduce((s, p) => s + (p[1] || 0), 0) : 1;
  return (
    <div className="cards">
      <section className="card span">
        <h4>Market snapshot</h4><div className="k" style={{ marginBottom: 12 }}>Real-time statistics & fundamentals</div>
        <div className="cards">
          <PriceCard d={d} />
          <Card title="Trading price ranges">
            <RangeRow label="DAY RANGE" lo={d.dayLo} hi={d.dayHi} v={d.last} />
            <RangeRow label="52W RANGE" lo={d.lo52} hi={d.hi52} v={d.last} />
            <RangeRow label="YTD RANGE" lo={d.loY} hi={d.hiY} v={d.last} />
          </Card>
          <Card title="Trading activity">
            <KV k="Previous close" v={`Rs. ${f2(d.prev)}`} /><KV k="Today's volume" v={d.vol.toLocaleString()} />
            <KV k="Total trades" v={d.trades} /><KV k="Turnover" v={`Rs. ${big(d.turn)}`} />
          </Card>
          <Card title="Capital & size">
            <KV k="Market cap" v={d.mcap == null ? "—" : `Rs. ${big(d.mcap)}`} /><KV k="Market share" v={pc(d.market_share, 2)} c="up" />
            <KV k="Shares issued" v={d.sh == null ? "—" : big(d.sh * 1e6)} /><KV k="Par value" v={d.par_value == null ? "—" : `Rs. ${f2(d.par_value)}`} />
          </Card>
          <Card title="Registry & beta">
            <KV k="ISIN registry" v={d.isin || "—"} /><KV k="Issue date" v={d.issue_date || "—"} />
            <KV k="ASI beta" v={nx(d.beta_aspi)} /><KV k="SPSL beta" v={nx(d.beta_sl20)} />
          </Card>
        </div>
      </section>
      {!have ? CARDS_SNAP.map(([t, s, sp]) => <Ph key={t} title={t} sub={s} span={sp} />) : <>
        <Card title="Capital structure">
          {cap.debt != null && cap.cash != null && cap.mcap ? <>
            <Waterfall mcap={cap.mcap} debt={cap.debt} minority={cap.minority} cash={cap.cash} ev={cap.ev} />
            <div className="grid2">
              <KV k="● Market cap" v={big(cap.mcap)} /><KV k="● Enterprise value" v={big(cap.ev)} />
              <KV k="● Debt" v={big(cap.debt)} /><KV k="● Cash & equivalents" v={big(cap.cash)} /><KV k="● Minority interest" v={big(cap.minority)} /></div></>
            : <div className="ph">Needs debt, cash and market cap.</div>}
        </Card>
        <Card title="Valuation summary">
          {parts ? <><Donut parts={parts.map((p) => ({ v: p[1] || 0, color: p[2] }))} sub="MARKET CAP" center={`Rs. ${big(vs.mcap)}`} />
            {parts.map(([n, v, c]) => <div key={n} className="vs"><div className="row"><span><i className="dot" style={{ background: c }} />{n}</span><b>Rs. {big(v)} <span className="chip2">{pc(((v || 0) / tot) * 100)}</span></b></div>
              <div className="trk2"><i style={{ width: ((v || 0) / tot) * 100 + "%", background: c }} /></div></div>)}</>
            : <div className="ph">Needs market cap.</div>}
        </Card>
        <ValRatios fin={fin} /><Perf fin={fin} /><Dividends fin={fin} />
      </>}
    </div>
  );
}

/* ---------- Financials sub-tab ---------- */
function Gaugecard({ title, value, max, reverse, fmt, foot, unit }) {
  return (<div className="tile gc"><div className="row"><div><div className="k">{title}</div><div className="k">Company</div></div>
    <div className="gv" style={{ color: value == null ? "var(--mut)" : bandColor(value, max, reverse) }}>{fmt(value)}</div></div>
    <Band value={value} max={max} reverse={reverse} unit={unit} /><div className="sm mut">{foot}</div></div>);
}

function Statement({ fin, title, chart, rows, chips }) {
  const [m, setM] = useState("Annual"), P = fin.periods[m === "Annual" ? "annual" : "quarterly"], last = P[P.length - 1];
  return (
    <Card title={title} span right={<Toggle value={m} options={["Annual", "Quarterly"]} onChange={setM} />}>
      {!last ? <div className="mut sm">No {m.toLowerCase()} data.</div> : <>
        {chips && <div className="chips">{chips(last).map(([k, v]) => <Tile key={k} k={k} v={v} />)}</div>}
        <Chart labels={P.map((p) => p.label)} series={chart(P)} />
        <Table head={newest(P).map((p) => p.label)} rows={rows.map(([k, f]) => [k, newest(P).map((p) => f(p))])} />
      </>}
    </Card>
  );
}

function FinSide({ d, fin }) {
  if (!fin.available) return <div className="cards">{CARDS_FIN.map(([t, s, sp]) => <Ph key={t} title={t} sub={s} span={sp} />)}</div>;
  const v = fin.valuation, an = fin.anatomy, bd = fin.balance_dna, A = fin.periods.annual, Q = fin.periods.quarterly, dv = fin.dividends;
  const chg = (x) => (x == null ? "" : `${x >= 0 ? "+" : ""}${x.toFixed(1)}% vs prior`);
  const bar = (n, c, t) => ({ name: n, color: c, type: "bar", values: t });
  return (
    <div className="cards">
      <Card title="Valuation snapshot" sub="Company multiples vs a typical CSE range" right={<div style={{ textAlign: "right" }}><div className="k">MARKET CAP</div><b>Rs. {big(v.mcap)}</b></div>} span>
        <div className="grid3">
          <Gaugecard title="P/E" value={v.pe} max={40} fmt={(x) => nx(x)} foot={`EPS ${nx(v.eps)}`} />
          <Gaugecard title="P/B" value={v.pb} max={4} fmt={(x) => nx(x)} foot={`Book / share ${nx(v.bvps)}`} />
          <Gaugecard title="ROE" value={v.roe} max={30} reverse fmt={(x) => pc(x)} unit="%" foot={`ROA ${pc(v.roa)}`} />
        </div>
        <div className="tile row" style={{ marginTop: 10 }}><b className="mut sm">DIVIDEND YIELD</b><b className="up">{pc(dv?.yield, 2)}</b></div>
        <div className="sm mut" style={{ marginTop: 6 }}>P/E uses trailing-12-month EPS where 4 quarters are stored. ROE and ROA use the latest annual figures.</div>
      </Card>
      <Card title="EPS trend" sub="Quarterly reported EPS">
        {Q.length ? <Chart labels={Q.map((p) => p.label)} f0={(x) => nx(x, 1)} series={[{ name: "EPS", color: C.blue, type: "line", values: Q.map((p) => p.eps) }]} /> : <div className="mut sm">No quarterly data.</div>}
      </Card>
      <Card title="Financial anatomy" sub={`Latest period: ${an.label}`}>
        <div className="grid2"><Tile k="TOTAL REVENUE" v={big(an.revenue)} sub={chg(an.rev_chg)} c={an.rev_chg >= 0 ? "up" : "dn"} />
          <Tile k="PROFIT AFTER TAX" v={big(an.pat)} sub={chg(an.pat_chg)} c={an.pat_chg >= 0 ? "up" : "dn"} /></div>
        <div className="grid4" style={{ marginTop: 10 }}>{an.tiles.map((t) => <Tile key={t.k} k={t.k} v={big(t.v)} sub={t.m == null ? "" : Math.round(t.m) + "%"} />)}</div>
      </Card>
      <Card title="Balance sheet DNA" sub={`As at ${bd.label}`}>
        <div className="grid3"><Tile k="CURRENT" v={xx(bd.current_ratio)} /><Tile k="D/E" v={xx(bd.de)} /><Tile k="ASSETS" v={big(bd.assets)} /></div>
        {bd.assets && bd.current_assets != null && <>
          <div className="row" style={{ marginTop: 10 }}><span className="mut">Current</span><b>{big(bd.current_assets)} · {Math.round((bd.current_assets / bd.assets) * 100)}%</b></div>
          <div className="trk2" style={{ height: 8 }}><i style={{ width: (bd.current_assets / bd.assets) * 100 + "%", background: C.blue }} /></div>
          <div className="row" style={{ marginTop: 6 }}><span className="mut">Non-current</span><b>{big(bd.non_current)}</b></div></>}
      </Card>
      <Card title="ROE drivers" sub="DuPont: margin × turnover × leverage" span>
        {A.length ? <>
          <Chart labels={A.map((p) => p.label)} f0={(x) => pc(x, 0)} f1={(x) => nx(x, 1) + "x"}
            series={[{ name: "Net margin %", color: C.blue, type: "line", axis: 0, values: A.map((p) => p.net_margin) },
              { name: "ROE %", color: C.teal, type: "line", axis: 0, values: A.map((p) => p.roe) },
              { name: "Turnover (right)", color: C.orange, type: "line", axis: 1, values: A.map((p) => p.turnover) },
              { name: "Leverage (right)", color: C.pink, type: "line", axis: 1, values: A.map((p) => p.leverage) }]} />
          <div className="ov"><table className="ft"><thead><tr><th>YEAR</th><th>MARGIN</th><th>TURNOVER</th><th>LEVERAGE</th><th>ROE</th></tr></thead>
            <tbody>{newest(A).map((p) => <tr key={p.label}><td>{p.label}</td><td>{pc(p.net_margin)}</td><td>{xx(p.turnover)}</td><td>{xx(p.leverage)}</td><td>{pc(p.roe)}</td></tr>)}</tbody></table></div></> : <div className="mut sm">No annual data.</div>}
      </Card>
      <Statement fin={fin} title="Income statement"
        chips={(p) => [["REVENUE", big(p.revenue)], ["COGS", cell(p, "cogs", true)], ["OPEX", cell(p, "opex", true)], ["OP. INC.", big(p.operating_income)], ["INTEREST", cell(p, "finance_cost", true)]]}
        chart={(P) => [bar("Revenue", C.blue, P.map((p) => p.revenue)), bar("Profit before tax", C.teal, P.map((p) => p.pbt)), bar("Profit after tax", C.orange, P.map((p) => p.net_income))]}
        rows={[["Revenue", (p) => cell(p, "revenue")], ["Cost of goods", (p) => cell(p, "cogs", true)], ["Operating expenses", (p) => cell(p, "opex", true)],
          ["Operating income", (p) => cell(p, "operating_income")], ["Finance cost", (p) => cell(p, "finance_cost", true)], ["Pretax income", (p) => cell(p, "pbt")],
          ["Income tax", (p) => cell(p, "tax", true)], ["Net income", (p) => cell(p, "net_income")]]} />
      <Statement fin={fin} title="Balance sheet"
        chart={(P) => [bar("Assets", C.blue, P.map((p) => p.total_assets)), bar("Liabilities", C.pink, P.map((p) => p.total_liabilities)), bar("Shareholder equity", C.teal, P.map((p) => p.equity))]}
        rows={[["Total assets", (p) => cell(p, "total_assets")], ["Current assets", (p) => cell(p, "current_assets")], ["Total liabilities", (p) => cell(p, "total_liabilities")],
          ["Current liabilities", (p) => cell(p, "current_liabilities")], ["Debt", (p) => cell(p, "debt")], ["Cash", (p) => cell(p, "cash")], ["Total equity", (p) => cell(p, "equity")]]} />
      <Statement fin={fin} title="Cash flow"
        chart={(P) => [{ name: "Operating", color: C.pink, type: "line", values: P.map((p) => p.cfo) }, { name: "Investing", color: C.blue, type: "line", values: P.map((p) => p.cfi) },
          { name: "Financing", color: C.teal, type: "line", values: P.map((p) => p.cff) }]}
        rows={[["Cash from operating", (p) => cell(p, "cfo")], ["Cash from investing", (p) => cell(p, "cfi")], ["Cash from financing", (p) => cell(p, "cff")], ["Free cash flow", (p) => cell(p, "fcf")]]} />
      <PerShare fin={fin} />
    </div>
  );
}

function PerShare({ fin }) {
  const [m, setM] = useState("Annual"), P = fin.periods[m === "Annual" ? "annual" : "quarterly"], l = P[P.length - 1];
  return (
    <Card title="Per-share metrics" span right={<Toggle value={m} options={["Annual", "Quarterly"]} onChange={setM} />}>
      {!l ? <div className="mut sm">No data.</div> : <>
        <div className="grid3"><Tile k="BOOK / SHARE" v={ps(l, "book")} /><Tile k="FCF / SHARE" v={ps(l, "fcf")} /><Tile k="CASH / SHARE" v={ps(l, "cash")} /></div>
        <Table head={newest(P).map((p) => p.label)} rows={[["Revenue / share", "revenue"], ["EBIT / share", "ebit"], ["EBITDA / share", "ebitda"], ["OCF / share", "ocf"], ["FCF / share", "fcf"],
          ["Book / share", "book"], ["Cash / share", "cash"], ["Debt / share", "debt"], ["Capex / share", "capex"]].map(([n, k]) => [n, newest(P).map((p) => ps(p, k))])} /></>}
    </Card>
  );
}

export { MarketSide, FinSide };
export default function Snapshot({ d }) {
  const [sub, setSub] = useState("Snapshot"), [fin, setFin] = useState(undefined);
  useEffect(() => { setFin(undefined); api(`/companies/${d.sym}/financials`).then(setFin, () => setFin({ available: false })); }, [d.sym]);
  /* While the server is reading this company's reports from the CSE, check again every few seconds. */
  const st = fin && !fin.available ? fin.sync?.state : null, loading = st === "running" || st === "queued";
  useEffect(() => {
    if (!loading) return undefined;
    const t = setTimeout(() => api(`/companies/${d.sym}/financials`).then(setFin, () => {}), 5000);
    return () => clearTimeout(t);
  }, [loading, fin, d.sym]);
  return (<>
    <div className="seg">{["Snapshot", "Financials"].map((s) => <button key={s} className={sub === s ? "on" : ""} onClick={() => setSub(s)}>{s}</button>)}</div>
    {fin && !fin.available && (loading
      ? <div className="warn row" style={{ alignItems: "center" }}><span className="spin" /><span>Reading this company's latest reports from the CSE. This takes about a minute; the page fills in by itself.</span></div>
      : <div className="warn"><span>No financial statements could be read for this company yet{fin.sync?.note ? ` (${fin.sync.note})` : ""}. The server keeps trying new reports automatically, so check back later.</span></div>)}
    {fin && fin.available && <div className="sm mut" style={{ margin: "4px 0 8px" }}>Source: {fin.source === "extracted" ? "company reports published on the CSE website (read automatically)" : fin.source}. Updated {fin.updated_at.slice(0, 10)}.</div>}
    {fin && fin.available && fin.checks.length > 0 && <div className="warn">Data checks: {fin.checks.join("; ")}</div>}
    {fin === undefined ? <div className="mut">Loading…</div> : sub === "Snapshot" ? <MarketSide d={d} fin={fin} /> : <FinSide d={d} fin={fin} />}
  </>);
}
