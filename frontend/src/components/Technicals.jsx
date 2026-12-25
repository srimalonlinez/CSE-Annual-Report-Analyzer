import { useEffect, useState } from "react";
import { Activity, CircleCheck, CircleX, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { big, f2, nx, pc } from "../util";
import { Bars, DOWN, Gauge, PALETTE, UP, WARN } from "./chartkit";
import { Details, Eyebrow, KV, LoadingCards, Meter, Notice, Placeholder, Section, Segmented, StatCard } from "./kit";

const RC = { "STRONG BUY": UP, BUY: UP, NEUTRAL: WARN, SELL: DOWN, "STRONG SELL": DOWN };
const RT = { "STRONG BUY": "text-up", BUY: "text-up", NEUTRAL: "text-warn", SELL: "text-down", "STRONG SELL": "text-down" };
const title = (s) => s.charAt(0) + s.slice(1).toLowerCase().replace(/ (\w)/, (m, c) => " " + c.toUpperCase());
const counts = (t) => `${t.buy} Buy · ${t.neu} Neutral · ${t.sell} Sell`;
const score = (s) => (s + 1) * 50;
const sigTone = (s) => (s > 0 ? "text-up" : s < 0 ? "text-down" : "text-warn");
const badgeTone = { up: "border-up/40 bg-up/10 text-up", down: "border-down/40 bg-down/10 text-down", warn: "border-warn/40 bg-warn/10 text-warn" };

function Verdict({ name, t, height = 170, extra }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <Eyebrow>{name}</Eyebrow>
      <Gauge value={score(t.score)} color={RC[t.rating]} label={title(t.rating)} sub={counts(t)} height={height} />
      {extra}
      <Badge variant="outline" className="mt-1">Confidence {t.confidence.toFixed(1)}%</Badge>
    </div>
  );
}

function SignalTable({ sigs }) {
  return (
    <Details label={`Signal details (${sigs.length})`} className="mt-4">
      <Table>
        <TableHeader><TableRow><TableHead>Indicator</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">Signal</TableHead></TableRow></TableHeader>
        <TableBody>{sigs.map((s) => (
          <TableRow key={s.name}><TableCell>{s.name}</TableCell><TableCell className="text-right tabular-nums">{s.value == null ? "—" : nx(s.value, 2)}</TableCell>
            <TableCell className={cn("text-right font-medium", sigTone(s.signal))}>{s.signal > 0 ? "Buy" : s.signal < 0 ? "Sell" : "Neutral"}</TableCell></TableRow>))}
        </TableBody>
      </Table>
    </Details>
  );
}

function Overview({ t }) {
  const o = t.overall, cr = t.cross, vt = t.volume_trend, rs = t.rsi, val = t.valuation;
  const vtone = { UNDERVALUED: "up", OVERVALUED: "down", "FAIRLY VALUED": "warn" }[val.tag];
  const death = cr.state === "death";
  return (
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <Section className="lg:col-span-2 xl:col-span-1">
        <Verdict name="Sentiment rating" t={o} height={190}
          extra={<p className="text-xs text-muted-foreground">{Math.round(o.pct.buy)}% Buy · {Math.round(o.pct.neu)}% Neutral · {Math.round(o.pct.sell)}% Sell · {o.total} signals</p>} />
        <div className="mt-4 grid grid-cols-2 gap-3 border-t pt-4">
          {[["MA rating", t.ma], ["Oscillators", t.osc]].map(([n, x]) => (
            <div key={n} className="flex flex-col items-center gap-1 text-center">
              <Eyebrow>{n}</Eyebrow>
              <Gauge value={score(x.score)} color={RC[x.rating]} label={title(x.rating)} height={100} />
              <span className="text-xs text-muted-foreground">{x.buy} Buy · {x.neu} Neu · {x.sell} Sell</span>
            </div>
          ))}
        </div>
      </Section>
      <div className="flex flex-col gap-4">
        <Section title="Valuation & analysis" action={
          <Tooltip><TooltipTrigger asChild><Badge variant="outline" className={cn(badgeTone[vtone])}>{val.tag}</Badge></TooltipTrigger>
            <TooltipContent className="max-w-64">{val.detail}</TooltipContent></Tooltip>}>
          <p className="text-sm text-muted-foreground">{val.detail}</p>
        </Section>
        <Section title="Moving-average signals" action={cr.state && (death ? <CircleX className="size-5 text-down" /> : <CircleCheck className="size-5 text-up" />)}>
          {cr.state ? <div className="flex flex-col gap-1">
            <span className={cn("text-xl font-semibold", death ? "text-down" : "text-up")}>{death ? "Death cross" : "Golden cross"}</span>
            <span className="text-sm text-muted-foreground">50-day SMA {death ? "below" : "above"} 200-day SMA · <span className={death ? "text-down" : "text-up"}>{death ? "bearish" : "bullish"} trend</span></span>
            {cr.event_days_ago != null && <span className="text-sm text-warn">New crossover {cr.event_days_ago === 0 ? "today" : `${cr.event_days_ago} session(s) ago`}</span>}
          </div> : <Placeholder title={`Needs 200 sessions of history (${t.bars} stored).`} />}
        </Section>
        <Section title="Volume activity" action={<Activity className="size-5 text-muted-foreground" />}>
          <div className="text-2xl font-semibold tabular-nums">{t.volume_surge_pct == null ? "—" : pc(t.volume_surge_pct, 1)}</div>
          <p className="text-sm text-muted-foreground">Turnover surge ratio</p>
        </Section>
      </div>
      <div className="flex flex-col gap-4">
        <Section title="6-month volume trend" action={vt?.pct != null && (
          <Badge variant="outline" className={cn(badgeTone[vt.pct < 0 ? "down" : "up"])}>{vt.pct < 0 ? "Downward" : "Upward"} {vt.pct.toFixed(1)}%</Badge>)}>
          {vt ? <Bars rows={[{ name: "Previous 6M", value: vt.previous }, { name: "Current 6M", value: vt.current }]} fmt={(v) => big(v, 1)} label="Shares traded"
            color={(r) => (r.name === "Current 6M" ? (vt.pct < 0 ? DOWN : UP) : "var(--muted-foreground)")} height={180} />
            : <Placeholder title={`Needs 252 sessions of history (${t.bars} stored).`} />}
        </Section>
        <Section title="Relative strength index" action={rs.status && (
          <Badge variant="outline" className={cn(badgeTone[rs.status === "OVERSOLD" ? "up" : rs.status === "OVERBOUGHT" ? "down" : "warn"])}>{title(rs.status)}</Badge>)}>
          <div className="mb-3 flex items-baseline gap-2"><span className="text-2xl font-semibold tabular-nums">{rs.value == null ? "—" : rs.value.toFixed(1)}</span>
            <span className="text-sm text-muted-foreground">RSI ({rs.period})</span></div>
          <Meter value={rs.value} tone={rs.value < 30 ? "up" : rs.value > 70 ? "down" : "warn"} />
          <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>Oversold &lt; 30</span><span>Neutral</span><span>Overbought &gt; 70</span></div>
        </Section>
      </div>
    </div>
  );
}

function Averages({ t }) {
  const b = t.bollinger, w = t.windows, ma = t.ma;
  const rows = [{ name: "Price", value: t.price }, ...w.map((p) => ({ name: `SMA ${p}`, value: t.sma[p] }))].filter((x) => x.value != null).sort((a, c) => c.value - a.value);
  const lo = Math.min(...rows.map((r) => r.value)), hi = Math.max(...rows.map((r) => r.value)), pad = (hi - lo) * 0.35 || 1;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section className="lg:col-span-2"><Verdict name="Moving averages rating" t={ma} /></Section>
      <Section title="Bollinger bands channel" description={b ? `Bollinger (${b.period}, 2σ) · price position in the band` : "Price position in the band"}
        action={b && <Badge variant="secondary">{Math.round(b.pos_pct)}% of range</Badge>}>
        {b ? <div className="flex flex-col gap-3">
          <Meter value={b.pos_pct} tone="chart1" className="h-2.5" />
          <div>
            <KV k="Upper band" v={`Rs. ${f2(b.upper)}`} tone="text-down" />
            <KV k="Basis line" v={`Rs. ${f2(b.basis)}`} />
            <KV k="Lower band" v={`Rs. ${f2(b.lower)}`} tone="text-up" />
          </div>
        </div> : <Placeholder title="Needs more price history." />}
      </Section>
      <Section title="Moving averages alignment" description="Price against its moving averages, highest first">
        <Bars rows={rows} vertical fmt={(v) => nx(v, 2)} label="Level" domain={[lo - pad, hi + pad]} height={56 + rows.length * 40}
          color={(r, i) => (r.name === "Price" ? "var(--foreground)" : PALETTE[(i % 4) + 1])} />
      </Section>
      <Section className="lg:col-span-2">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {w.map((p) => <StatCard key={p} label={`SMA ${p}`} value={t.sma[p] == null ? "—" : `Rs. ${f2(t.sma[p])}`} />)}
          <StatCard label="VWAP" value={t.vwap == null ? "—" : `Rs. ${f2(t.vwap)}`} />
        </div>
        <SignalTable sigs={ma.signals} />
      </Section>
    </div>
  );
}

function Oscillators({ t }) {
  const o = t.osc, m = t.macd, q = t.quick;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section className="lg:col-span-2"><Verdict name="Oscillators rating" t={o} /></Section>
      <Section title="MACD oscillator" description="Trend strength" action={<Badge variant="outline" className={cn(badgeTone[m.hist < 0 ? "down" : "up"])}>{m.status}</Badge>}>
        <div className="mb-3 grid grid-cols-3 gap-3">
          <StatCard label="MACD line" value={nx(m.macd, 3)} tone={m.macd >= 0 ? "text-up" : "text-down"} />
          <StatCard label="Signal line" value={nx(m.signal, 3)} />
          <StatCard label="Histogram" value={nx(m.hist, 3)} tone={m.hist >= 0 ? "text-up" : "text-down"} />
        </div>
        <Bars rows={[{ name: "MACD", value: m.macd }, { name: "Signal", value: m.signal }, { name: "Histogram", value: m.hist }]} fmt={(v) => nx(v, 3)} zero
          label="Value" color={(r) => (r.value >= 0 ? UP : DOWN)} height={180} />
      </Section>
      <Section title="Quick statistics">
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="ATR (volatility)" value={q.atr == null ? "—" : nx(q.atr)} /><StatCard label="Beta vs ASPI" value={q.beta == null ? "—" : nx(q.beta)} />
          <StatCard label="P/E" value={q.pe == null ? "N/A" : nx(q.pe)} /><StatCard label="P/B" value={q.pb == null ? "N/A" : nx(q.pb)} />
          <StatCard label="EPS" value={q.eps == null ? "N/A" : nx(q.eps)} /><StatCard label="Dividend yield" value={q.div_yield == null ? "N/A" : pc(q.div_yield, 2)} tone={q.div_yield == null ? "" : "text-up"} />
        </div>
        <SignalTable sigs={o.signals} />
      </Section>
    </div>
  );
}

export default function Technicals({ d }) {
  const [tf, setTf] = useState("1M"), [t, setT] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => {
    let live = true; setErr("");
    api(`/companies/${d.sym}/technicals?tf=${tf}`).then((r) => live && setT(r), (e) => live && setErr(e.message));
    return () => { live = false; };
  }, [d.sym, tf]);
  useEffect(() => { setT(undefined); }, [d.sym]);
  return (
    <Tabs defaultValue="overview" className="gap-4">
      <Card size="sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><TrendingUp className="size-5 text-muted-foreground" />
            <div><div className="font-medium">Technical analysis</div><div className="text-xs text-muted-foreground">Momentum and trend indicators</div></div></div>
          <div className="flex flex-wrap items-center gap-3">
            <TabsList><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="averages">Averages</TabsTrigger><TabsTrigger value="oscillators">Oscillators</TabsTrigger></TabsList>
            <Segmented value={tf} onChange={setTf} options={["Day", "1M", "6M", "1Y"]} label="Timeframe" />
          </div>
        </CardContent>
      </Card>
      {err && <Notice error>{err}</Notice>}
      {t === undefined && !err ? <LoadingCards n={3} /> : t && t.enough === false
        ? <Notice>Price history is still loading automatically ({t.bars} of {t.need} sessions needed for Technicals).</Notice>
        : t && <>
          <TabsContent value="overview"><Overview t={t} /></TabsContent>
          <TabsContent value="averages"><Averages t={t} /></TabsContent>
          <TabsContent value="oscillators"><Oscillators t={t} /></TabsContent>
        </>}
    </Tabs>
  );
}
