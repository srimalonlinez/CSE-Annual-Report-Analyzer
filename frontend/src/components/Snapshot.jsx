import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { big, f2, nx, pc, sg, tone, xx } from "../util";
import { Bars, ComboChart, Donut, Gauge, PALETTE, PriceArea, UP, DOWN, WARN, Waterfall } from "./chartkit";
import { DataTable, KV, Loading, Meter, Notice, Placeholder, RangeMeter, Section, Segmented, Stat, StatCard } from "./kit";
import { Delta } from "./Live";

const newest = (ps, n = 5) => ps.slice(-n).reverse();
const cell = (p, k, neg, f = big) => (p[k] == null ? "—" : f(neg ? -p[k] : p[k]));
const ps = (p, k) => nx(p.ps?.[k]);
const rs = (v) => (v == null ? "—" : `Rs. ${f2(v)}`);
const WAITING = "Waiting for this company's financial statements.";
const CARDS_SNAP = ["Capital structure", "Valuation summary", "Valuation ratios", "Performance", "Dividends"];
const CARDS_FIN = ["Valuation snapshot", "EPS trend", "Financial anatomy", "Balance sheet DNA", "ROE drivers", "Income statement", "Balance sheet", "Cash flow", "Per-share metrics"];
const WIDE = new Set(["Dividends", "Valuation snapshot", "ROE drivers", "Income statement", "Balance sheet", "Cash flow", "Per-share metrics"]);

const Waiting = ({ title }) => <Section title={title} className={cn(WIDE.has(title) && "lg:col-span-2")}><Placeholder title={WAITING} /></Section>;
const Grid = ({ children, className }) => <div className={cn("grid gap-4 lg:grid-cols-2", className)}>{children}</div>;

/* Annual / quarterly switch kept by each card. */
function usePeriods(fin) {
  const [m, setM] = useState("Annual");
  return [m, setM, fin.periods[m === "Annual" ? "annual" : "quarterly"]];
}
const PeriodSwitch = ({ m, setM }) => <Segmented value={m} onChange={setM} options={["Annual", "Quarterly"]} label="Period" />;

/* ---------- Snapshot sub-tab ---------- */
function Perf({ fin }) {
  const [m, setM, P] = usePeriods(fin);
  return (
    <Section title="Performance" description="Revenue, net income and net margin" action={<PeriodSwitch m={m} setM={setM} />}>
      {P.length ? <ComboChart data={P} yFmt={(v) => pc(v, 0)} y2Fmt={(v) => big(v, 1)}
        series={[{ key: "revenue", label: "Revenue", type: "bar", axis: "right" }, { key: "net_income", label: "Net income", type: "bar", axis: "right", color: PALETTE[2] },
          { key: "net_margin", label: "Net margin %", type: "line", axis: "left", color: PALETTE[1] }]} />
        : <Placeholder title={`No ${m.toLowerCase()} data.`} />}
    </Section>
  );
}

function ValRatios({ fin }) {
  const [m, setM, P] = usePeriods(fin);
  const has = P.some((p) => p.pe != null || p.pb != null);
  return (
    <Section title="Valuation ratios" description="P/B (left axis) and P/E (right axis) at each period end" action={<PeriodSwitch m={m} setM={setM} />}>
      {has ? <ComboChart data={P} yFmt={(v) => nx(v)} y2Fmt={(v) => nx(v, 1)}
        series={[{ key: "pb", label: "P/B", type: "line", axis: "left" }, { key: "pe", label: "P/E", type: "line", axis: "right", color: PALETTE[1] }]} />
        : <Placeholder title="Needs stored price history covering each period end.">It fills in as history accumulates.</Placeholder>}
    </Section>
  );
}

function Dividends({ fin }) {
  const dv = fin.dividends;
  if (!dv) return <Section title="Dividends" className="lg:col-span-2"><Placeholder title="No dividend records loaded." /></Section>;
  const last = dv.history.length ? Math.max(...dv.history.map((h) => h.year)) : null;
  const hist = last == null ? [] : Array.from({ length: 5 }, (_, i) => last - 4 + i).map((y) => ({ name: String(y), value: dv.history.find((h) => h.year === y)?.dps || 0 }));
  return (
    <Section title="Dividends" className="lg:col-span-2">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Dividend summary</span>
          {dv.payout != null
            ? <Donut parts={[{ key: "payout", label: "Payout ratio (TTM)", value: Math.min(dv.payout, 100), color: PALETTE[2] }, { key: "retained", label: "Earnings retained", value: dv.retained, color: "var(--muted)" }]}
                center={Math.round(dv.payout) + "%"} sub="PAYOUT" fmt={(v) => pc(v, 1)} height={190} />
            : <p className="py-3 text-sm text-muted-foreground">Payout ratio needs positive trailing EPS.</p>}
          <div>
            <KV k="Dividend yield (TTM)" v={dv.yield == null ? "N/A" : pc(dv.yield, 2)} /><KV k="Payout ratio (TTM)" v={dv.payout == null ? "N/A" : pc(dv.payout, 2)} />
            <KV k="Last payment" v={rs(dv.last_dps)} /><KV k="Last ex-dividend date" v={dv.last_ex || "N/A"} />
            {dv.last_record && <KV k="Last record date" v={dv.last_record} />}<KV k="Last payment date" v={dv.last_pay || "N/A"} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Dividend history (per share, by year)</span>
          {hist.length ? <Bars rows={hist} fmt={(v) => nx(v)} label="Dividend per share" color={() => PALETTE[2]} height={260} /> : <Placeholder title="No dividend history." />}
        </div>
      </div>
    </Section>
  );
}

function PriceCard({ d }) {
  const cs = (d.c || []).slice(-60);
  return (
    <Section title="Last traded price" className="lg:col-span-2"
      action={d.last != null && <Delta chg={d.chg || 0} chgP={d.chgP || 0} />}>
      <div className="mb-2 text-3xl font-semibold tabular-nums">{rs(d.last)}</div>
      {cs.length > 1 ? <>
        <PriceArea points={cs.map((close, i) => ({ i, close }))} prev={d.prev} fmt={(v) => rs(v)} />
        <p className="text-xs text-muted-foreground">Last {cs.length} sessions (daily closes) · dashed line = previous close {rs(d.prev)}</p>
      </> : <p className="text-sm text-muted-foreground">Previous close {rs(d.prev)}. The chart appears once daily history is stored.</p>}
    </Section>
  );
}

function CapitalStructure({ cap }) {
  if (!(cap.debt != null && cap.cash != null && cap.mcap)) return <Section title="Capital structure"><Placeholder title="Needs debt, cash and market cap." /></Section>;
  const top = cap.mcap + cap.debt + (cap.minority || 0);
  const steps = [{ name: "Market cap", from: 0, to: cap.mcap, kind: "total" }, { name: "+ Debt", from: cap.mcap, to: cap.mcap + cap.debt, kind: "add" },
    ...(cap.minority ? [{ name: "+ Minority", from: cap.mcap + cap.debt, to: top, kind: "add" }] : []),
    { name: "− Cash", from: top, to: top - cap.cash, kind: "less" }, { name: "EV", from: 0, to: cap.ev, kind: "total" }];
  return (
    <Section title="Capital structure" description="From market value to enterprise value">
      <Waterfall steps={steps} fmt={(v) => big(v, 1)} />
      <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
        <KV k="Market cap" v={big(cap.mcap)} /><KV k="Enterprise value" v={big(cap.ev)} />
        <KV k="Debt" v={big(cap.debt)} /><KV k="Cash & equivalents" v={big(cap.cash)} /><KV k="Minority interest" v={big(cap.minority)} />
      </div>
    </Section>
  );
}

function ValuationSummary({ vs }) {
  if (!vs?.mcap) return <Section title="Valuation summary"><Placeholder title="Needs market cap." /></Section>;
  const parts = [{ key: "mcap", label: "Market cap", value: vs.mcap }, { key: "revenue", label: "Revenue", value: vs.revenue }, { key: "net_income", label: "Net income", value: vs.net_income }]
    .map((p, i) => ({ ...p, color: PALETTE[[0, 2, 4][i]], bar: ["chart1", "chart3", "chart5"][i] }));
  const tot = parts.reduce((s, p) => s + Math.max(0, p.value || 0), 0) || 1;
  return (
    <Section title="Valuation summary" description="Market value against the latest full-year revenue and profit">
      <Donut parts={parts} center={`Rs. ${big(vs.mcap)}`} sub="MARKET CAP" fmt={(v) => `Rs. ${big(v)}`} />
      <div className="mt-2 flex flex-col gap-3">
        {parts.map((p) => (
          <div key={p.key} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2"><span className="size-2.5 rounded-[2px]" style={{ background: p.color }} />{p.label}</span>
              <span className="font-medium tabular-nums">Rs. {big(p.value)} <Badge variant="secondary" className="ml-1">{pc((Math.max(0, p.value || 0) / tot) * 100)}</Badge></span>
            </div>
            <Meter value={Math.max(0, p.value || 0)} max={tot} tone={p.bar} className="h-1.5" />
          </div>
        ))}
      </div>
    </Section>
  );
}

function MarketSide({ d, fin }) {
  const have = fin && fin.available;
  return (<>
    <div className="flex flex-col gap-1"><h2 className="text-lg font-semibold">Market snapshot</h2><p className="text-sm text-muted-foreground">Real-time statistics and fundamentals</p></div>
    <Grid>
      <PriceCard d={d} />
      <Section title="Trading price ranges">
        <RangeMeter label="Day range" lo={d.dayLo} hi={d.dayHi} v={d.last} fmt={rs} />
        <RangeMeter label="52-week range" lo={d.lo52} hi={d.hi52} v={d.last} fmt={rs} />
        <RangeMeter label="Year-to-date range" lo={d.loY} hi={d.hiY} v={d.last} fmt={rs} />
      </Section>
      <Section title="Trading activity">
        <KV k="Previous close" v={rs(d.prev)} /><KV k="Today's volume" v={d.vol.toLocaleString()} />
        <KV k="Total trades" v={d.trades} /><KV k="Turnover" v={`Rs. ${big(d.turn)}`} />
      </Section>
      <Section title="Capital & size">
        <KV k="Market cap" v={d.mcap == null ? "—" : `Rs. ${big(d.mcap)}`} /><KV k="Share of total market value" v={pc(d.market_share, 2)} />
        <KV k="Shares issued" v={d.sh == null ? "—" : big(d.sh * 1e6)} /><KV k="Par value" v={rs(d.par_value)} />
      </Section>
      <Section title="Registry & beta">
        <KV k="ISIN" v={d.isin || "—"} /><KV k="Issue date" v={d.issue_date || "—"} />
        <KV k="Beta vs ASPI" v={nx(d.beta_aspi)} /><KV k="Beta vs S&P SL20" v={nx(d.beta_sl20)} />
      </Section>
      {!have ? CARDS_SNAP.map((t) => <Waiting key={t} title={t} />) : <>
        <CapitalStructure cap={fin.capital} /><ValuationSummary vs={fin.val_summary} />
        <ValRatios fin={fin} /><Perf fin={fin} /><Dividends fin={fin} />
      </>}
    </Grid>
  </>);
}

/* ---------- Financials sub-tab ---------- */
const bandTone = (v, max, reverse) => {
  const p = Math.max(0, Math.min(1, v / max));
  const good = reverse ? p > 2 / 3 : p < 1 / 3, bad = reverse ? p < 1 / 3 : p > 2 / 3;
  return good ? UP : bad ? DOWN : WARN;
};
function MultipleGauge({ title, value, max, reverse, fmt, foot }) {
  return (
    <StatGauge title={title} foot={foot}>
      <Gauge value={value == null ? 0 : (value / max) * 100} color={value == null ? "var(--muted-foreground)" : bandTone(value, max, reverse)}
        label={fmt(value)} sub={`scale 0 – ${max}${title === "ROE" ? "%" : ""}`} height={130} />
    </StatGauge>
  );
}
const StatGauge = ({ title, foot, children }) => (
  <div className="flex flex-col items-center gap-1 rounded-lg border bg-muted/30 p-3">
    <span className="self-start text-xs font-medium text-muted-foreground">{title}</span>{children}<span className="text-xs text-muted-foreground">{foot}</span>
  </div>
);

function Statement({ fin, title, chart, rows, chips, lines }) {
  const [m, setM, P] = usePeriods(fin), last = P[P.length - 1];
  return (
    <Section title={title} className="lg:col-span-2" action={<PeriodSwitch m={m} setM={setM} />}>
      {!last ? <Placeholder title={`No ${m.toLowerCase()} data.`} /> : <div className="flex flex-col gap-4">
        {chips && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{chips(last).map(([k, v]) => <StatCard key={k} label={k} value={v} />)}</div>}
        <ComboChart data={P} yFmt={(v) => big(v, 1)} series={chart.map((s) => ({ ...s, type: lines ? "line" : "bar" }))} />
        <DataTable firstHead="Line item" head={newest(P).map((p) => p.label)} rows={rows.map(([k, f]) => [k, newest(P).map((p) => f(p))])} />
      </div>}
    </Section>
  );
}

function PerShare({ fin }) {
  const [m, setM, P] = usePeriods(fin), l = P[P.length - 1];
  return (
    <Section title="Per-share metrics" className="lg:col-span-2" action={<PeriodSwitch m={m} setM={setM} />}>
      {!l ? <Placeholder title="No data." /> : <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3"><StatCard label="Book / share" value={ps(l, "book")} /><StatCard label="FCF / share" value={ps(l, "fcf")} /><StatCard label="Cash / share" value={ps(l, "cash")} /></div>
        <DataTable firstHead="Per share" head={newest(P).map((p) => p.label)} rows={[["Revenue / share", "revenue"], ["EBIT / share", "ebit"], ["EBITDA / share", "ebitda"],
          ["OCF / share", "ocf"], ["FCF / share", "fcf"], ["Book / share", "book"], ["Cash / share", "cash"], ["Debt / share", "debt"], ["Capex / share", "capex"]]
          .map(([n, k]) => [n, newest(P).map((p) => ps(p, k))])} />
      </div>}
    </Section>
  );
}

function FinSide({ fin }) {
  if (!fin.available) return <Grid>{CARDS_FIN.map((t) => <Waiting key={t} title={t} />)}</Grid>;
  const v = fin.valuation, an = fin.anatomy, bd = fin.balance_dna, A = fin.periods.annual, Q = fin.periods.quarterly, dv = fin.dividends;
  const chg = (x) => (x == null ? "" : `${x >= 0 ? "+" : ""}${x.toFixed(1)}% vs prior`);
  return (
    <Grid>
      <Section title="Valuation snapshot" description="Company multiples against a typical CSE range" className="lg:col-span-2"
        action={<div className="text-right"><div className="text-xs text-muted-foreground">Market cap</div><div className="font-semibold tabular-nums">Rs. {big(v.mcap)}</div></div>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <MultipleGauge title="P/E" value={v.pe} max={40} fmt={(x) => nx(x)} foot={`EPS ${nx(v.eps)}`} />
          <MultipleGauge title="P/B" value={v.pb} max={4} fmt={(x) => nx(x)} foot={`Book / share ${nx(v.bvps)}`} />
          <MultipleGauge title="ROE" value={v.roe} max={30} reverse fmt={(x) => pc(x)} foot={`ROA ${pc(v.roa)}`} />
        </div>
        <div className="mt-3 flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Dividend yield (TTM)</span><span className="font-semibold text-up tabular-nums">{pc(dv?.yield, 2)}</span></div>
        <p className="mt-2 text-xs text-muted-foreground">P/E uses trailing-12-month EPS where four quarters are stored, else the latest annual EPS. ROE and ROA use the latest annual figures.</p>
      </Section>
      <Section title="EPS trend" description="Quarterly reported EPS">
        {Q.length ? <ComboChart data={Q} yFmt={(x) => nx(x, 1)} legend={false} series={[{ key: "eps", label: "EPS", type: "line" }]} /> : <Placeholder title="No quarterly data." />}
      </Section>
      <Section title="Financial anatomy" description={`Latest period: ${an.label}`}>
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="Total revenue" value={big(an.revenue)} sub={chg(an.rev_chg)} tone={an.rev_chg == null ? "" : tone(an.rev_chg)} />
          <StatCard label="Profit after tax" value={big(an.pat)} sub={chg(an.pat_chg)} tone={an.pat_chg == null ? "" : tone(an.pat_chg)} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {an.tiles.map((t) => <StatCard key={t.k} label={t.k.charAt(0) + t.k.slice(1).toLowerCase()} value={big(t.v)} sub={t.m == null ? "" : `${Math.round(t.m)}% of revenue`} />)}
        </div>
      </Section>
      <Section title="Balance sheet DNA" description={`As at ${bd.label}`}>
        <div className="grid grid-cols-3 gap-3"><StatCard label="Current ratio" value={xx(bd.current_ratio)} /><StatCard label="Debt / equity" value={xx(bd.de)} /><StatCard label="Total assets" value={big(bd.assets)} /></div>
        {bd.assets && bd.current_assets != null && (
          <div className="mt-4 flex flex-col gap-2">
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">Current assets</span>
              <span className="font-medium tabular-nums">{big(bd.current_assets)} · {Math.round((bd.current_assets / bd.assets) * 100)}%</span></div>
            <Meter value={bd.current_assets} max={bd.assets} tone="chart1" />
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">Non-current assets</span><span className="font-medium tabular-nums">{big(bd.non_current)}</span></div>
          </div>
        )}
      </Section>
      <Section title="ROE drivers" description="DuPont: net margin × asset turnover × leverage" className="lg:col-span-2">
        {A.length ? <div className="flex flex-col gap-4">
          <ComboChart data={A} yFmt={(x) => pc(x, 0)} y2Fmt={(x) => nx(x, 1) + "x"}
            series={[{ key: "net_margin", label: "Net margin %", type: "line", axis: "left" }, { key: "roe", label: "ROE %", type: "line", axis: "left", color: PALETTE[2] },
              { key: "turnover", label: "Asset turnover (right)", type: "line", axis: "right", color: PALETTE[1] }, { key: "leverage", label: "Leverage (right)", type: "line", axis: "right", color: PALETTE[3] }]} />
          <DataTable firstHead="Year" head={["Net margin", "Turnover", "Leverage", "ROE"]}
            rows={newest(A).map((p) => [p.label, [pc(p.net_margin), xx(p.turnover), xx(p.leverage), pc(p.roe)]])} />
        </div> : <Placeholder title="No annual data." />}
      </Section>
      <Statement fin={fin} title="Income statement"
        chips={(p) => [["Revenue", big(p.revenue)], ["Cost of sales", cell(p, "cogs", true)], ["Operating expenses", cell(p, "opex", true)], ["Operating income", big(p.operating_income)], ["Finance cost", cell(p, "finance_cost", true)]]}
        chart={[{ key: "revenue", label: "Revenue" }, { key: "pbt", label: "Profit before tax", color: PALETTE[2] }, { key: "net_income", label: "Profit after tax", color: PALETTE[1] }]}
        rows={[["Revenue", (p) => cell(p, "revenue")], ["Cost of sales", (p) => cell(p, "cogs", true)], ["Operating expenses", (p) => cell(p, "opex", true)],
          ["Operating income", (p) => cell(p, "operating_income")], ["Finance cost", (p) => cell(p, "finance_cost", true)], ["Profit before tax", (p) => cell(p, "pbt")],
          ["Income tax", (p) => cell(p, "tax", true)], ["Net income", (p) => cell(p, "net_income")]]} />
      <Statement fin={fin} title="Balance sheet"
        chart={[{ key: "total_assets", label: "Assets" }, { key: "total_liabilities", label: "Liabilities", color: PALETTE[3] }, { key: "equity", label: "Shareholders' equity", color: PALETTE[2] }]}
        rows={[["Total assets", (p) => cell(p, "total_assets")], ["Current assets", (p) => cell(p, "current_assets")], ["Total liabilities", (p) => cell(p, "total_liabilities")],
          ["Current liabilities", (p) => cell(p, "current_liabilities")], ["Debt", (p) => cell(p, "debt")], ["Cash", (p) => cell(p, "cash")], ["Total equity", (p) => cell(p, "equity")]]} />
      <Statement fin={fin} title="Cash flow" lines
        chart={[{ key: "cfo", label: "Operating", color: PALETTE[3] }, { key: "cfi", label: "Investing" }, { key: "cff", label: "Financing", color: PALETTE[2] }]}
        rows={[["Cash from operating", (p) => cell(p, "cfo")], ["Cash from investing", (p) => cell(p, "cfi")], ["Cash from financing", (p) => cell(p, "cff")], ["Free cash flow", (p) => cell(p, "fcf")]]} />
      <PerShare fin={fin} />
    </Grid>
  );
}

export default function Snapshot({ d, sub = "snapshot" }) {
  const [fin, setFin] = useState(undefined);
  useEffect(() => { setFin(undefined); api(`/companies/${d.sym}/financials`).then(setFin, () => setFin({ available: false })); }, [d.sym]);
  /* While the server is reading this company's reports from the CSE, check again every few seconds. */
  const st = fin && !fin.available ? fin.sync?.state : null, loading = st === "running" || st === "queued";
  useEffect(() => {
    if (!loading) return undefined;
    const t = setTimeout(() => api(`/companies/${d.sym}/financials`).then(setFin, () => {}), 5000);
    return () => clearTimeout(t);
  }, [loading, fin, d.sym]);
  return (
    <Tabs defaultValue={sub} className="gap-4">
      <TabsList><TabsTrigger value="snapshot" className="px-4">Snapshot</TabsTrigger><TabsTrigger value="financials" className="px-4">Financials</TabsTrigger></TabsList>
      {fin && !fin.available && (loading
        ? <Alert><Spinner /><AlertDescription>Reading this company's latest reports from the CSE. This takes about a minute; the page fills in by itself.</AlertDescription></Alert>
        : <Notice>No financial statements could be read for this company yet{fin.sync?.note ? ` (${fin.sync.note})` : ""}. The server keeps trying new reports automatically, so check back later.</Notice>)}
      {fin?.available && <p className="text-xs text-muted-foreground">Source: {fin.source === "extracted" ? "company reports published on the CSE website (read automatically)" : fin.source}. Updated {fin.updated_at.slice(0, 10)}.</p>}
      {fin?.available && fin.checks.length > 0 && <Notice title="Data checks">{fin.checks.join("; ")}</Notice>}
      {fin === undefined ? <Loading /> : <>
        <TabsContent value="snapshot" className="flex flex-col gap-4"><MarketSide d={d} fin={fin} /></TabsContent>
        <TabsContent value="financials" className="flex flex-col gap-4"><FinSide fin={fin} /></TabsContent>
      </>}
    </Tabs>
  );
}
