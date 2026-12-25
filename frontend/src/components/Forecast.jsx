import { Suspense, lazy, useEffect, useId, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { f2, nx, pc, sg, tone } from "../util";
import { Bars, DOWN, PALETTE, UP, tipFormatter } from "./chartkit";
import { Details, Eyebrow, KV, Loading, Meter, Notice, Placeholder, Section, StatCard } from "./kit";

const AiForecast = lazy(() => import("./AiForecast"));
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const badgeTone = (n) => (n >= 0 ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down");

/* Month label n months after an ISO start date. */
const monthLabel = (start, m, withYear) => {
  const [y, mo, d] = start.split("-").map(Number), t = new Date(Date.UTC(y, mo - 1 + m, d));
  return withYear ? `${MON[t.getUTCMonth()]} ${String(t.getUTCFullYear()).slice(2)}` : MON[t.getUTCMonth()];
};

/* 12-month Min / Avg / Max outlook with the range between Min and Max shaded.
   rows: [{ m, min, avg, max }] for m = 0..12 (any subset, e.g. just 0 and 12). */
export function ForecastChart({ rows, price, start, height = 280 }) {
  const id = useId().replace(/:/g, "");
  const config = { max: { label: "Max (P90)", color: UP }, avg: { label: "Avg", color: PALETTE[0] }, min: { label: "Min (P10)", color: DOWN }, band: { label: "Range", color: PALETTE[0] } };
  const data = rows.map((r) => ({ ...r, band: [r.min, r.max] }));
  const vals = rows.flatMap((r) => [r.min, r.max]).concat(price), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.12 || 1;
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <ComposedChart data={data} margin={{ top: 10, right: 4, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id={`band-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-band)" stopOpacity={0.04} /><stop offset="100%" stopColor="var(--color-band)" stopOpacity={0.22} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="m" type="number" domain={[0, 12]} ticks={[0, 3, 6, 9, 12]} interval={0} tickLine={false} axisLine={false} tickMargin={8}
          tickFormatter={(m) => (m === 0 ? "Today" : monthLabel(start, m, m === 12))} />
        <YAxis orientation="right" domain={[lo - pad, hi + pad]} tickLine={false} axisLine={false} width={52} tickFormatter={(v) => v.toFixed(2)} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, p) => { const m = p?.[0]?.payload?.m; return m == null ? "" : m === 0 ? "Today" : `${m} months · ${monthLabel(start, m, true)}`; }}
          formatter={tipFormatter(config, (v) => (Array.isArray(v) ? `${nx(v[0])} – ${nx(v[1])}` : nx(v)))} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Area dataKey="band" type="linear" stroke="none" fill={`url(#band-${id})`} tooltipType="none" legendType="none" isAnimationActive={false} />
        <ReferenceLine y={price} stroke="var(--muted-foreground)" strokeDasharray="2 4" label={{ value: `Today ${nx(price)}`, position: "insideBottomLeft", fill: "var(--muted-foreground)", fontSize: 11 }} />
        <Line dataKey="max" type="monotone" stroke="var(--color-max)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
        <Line dataKey="avg" type="monotone" stroke="var(--color-avg)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        <Line dataKey="min" type="monotone" stroke="var(--color-min)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
        <ReferenceDot x={0} y={price} r={5} fill="var(--color-avg)" stroke="var(--background)" strokeWidth={2} />
      </ComposedChart>
    </ChartContainer>
  );
}

/* The three 12-month estimates as small cards. */
export const Estimates = ({ min, avg, max, pmin, pavg, pmax }) => (
  <div className="grid grid-cols-3 gap-3">
    {[["Min estimate", min, pmin], ["Avg estimate", avg, pavg], ["Max estimate", max, pmax]].map(([k, v, p]) =>
      <StatCard key={k} label={k} value={`Rs. ${f2(v)}`} sub={sg(p)} tone={tone(p)} />)}
  </div>
);

function MonthTable({ f }) {
  return (
    <Section title="Month-by-month forecast" description="How the 12-month range builds up, one month at a time">
      <Table>
        <TableHeader><TableRow><TableHead>Month</TableHead><TableHead className="text-right">Min (P10)</TableHead><TableHead className="text-right">Avg</TableHead>
          <TableHead className="text-right">Max (P90)</TableHead><TableHead className="text-right">Avg vs today</TableHead></TableRow></TableHeader>
        <TableBody>{f.mc.filter((x) => x.m > 0).map((x) => { const p = (x.mean / f.price - 1) * 100; return (
          <TableRow key={x.m}><TableCell>{x.m}M · {monthLabel(f.start, x.m, true)}</TableCell><TableCell className="text-right text-down tabular-nums">{f2(x.p10)}</TableCell>
            <TableCell className="text-right tabular-nums">{f2(x.mean)}</TableCell><TableCell className="text-right text-up tabular-nums">{f2(x.p90)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", tone(p))}>{sg(p)}</TableCell></TableRow>); })}
        </TableBody>
      </Table>
      <p className="mt-3 text-xs text-muted-foreground">Each month is the 10th percentile, mean and 90th percentile of 1,000 simulated price paths after that many trading days (21 per month). The range widens with the square root of time, so later months are less certain.</p>
    </Section>
  );
}

const SCN = { Bull: ["text-up", "up"], Base: ["text-chart-1", "chart1"], Bear: ["text-down", "down"] };

export function ForecastView({ f }) {
  const e = f.est, sc = f.scenarios, risk = f.risk < 34 ? "up" : f.risk < 67 ? "warn" : "down";
  const rows = f.mc?.length ? f.mc.map((x) => ({ m: x.m, min: x.p10, avg: x.mean, max: x.p90 })) : [{ m: 0, min: f.price, avg: f.price, max: f.price }, { m: 12, min: e.min, avg: e.avg, max: e.max }];
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Section title="Price forecast" description="12-month outlook · statistical model" action={<Badge variant="outline" className={badgeTone(e.avg_pct)}>{sg(e.avg_pct)} avg</Badge>}>
        <ForecastChart rows={rows} price={f.price} start={f.start} />
      </Section>
      <Estimates min={e.min} avg={e.avg} max={e.max} pmin={e.min_pct} pavg={e.avg_pct} pmax={e.max_pct} />
      <p className="text-xs text-muted-foreground">Min / Max are the 10th / 90th percentile of 1,000 simulated price paths and Avg is their mean. The simulation assumes returns average the risk-free rate, so it shows how uncertain the price is. It is not a prediction.</p>
      <MonthTable f={f} />
      <Section title="Risk assessment & targets" description="Risk-adjusted valuation models"
        action={<Badge variant="outline" className={cn(risk === "up" ? "border-up/40 text-up" : risk === "warn" ? "border-warn/40 text-warn" : "border-down/40 text-down")}>{f.risk_label}</Badge>}>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between"><Eyebrow>Overall risk score</Eyebrow><span><span className="text-xl font-semibold tabular-nums">{f.risk}</span> <span className="text-muted-foreground">/ 100</span></span></div>
            <Meter value={f.risk} tone={risk} className="h-2.5" />
            <div className="flex justify-between text-xs text-muted-foreground"><span>Conservative</span><span>Moderate</span><span>Aggressive</span></div>
          </div>
          <div className="flex flex-col gap-2">
            <Eyebrow>Valuation discount path</Eyebrow>
            {f.adj != null
              ? <Bars rows={[{ name: "Current price", value: f.price }, { name: "Risk-adjusted", value: f.adj }, { name: "Base value", value: f.base }]} vertical fmt={(v) => `Rs. ${f2(v)}`}
                  label="Value" color={(r, i) => [MUTED_BAR, PALETTE[0], PALETTE[1]][i]} height={160} domain={[0, "auto"]} />
              : <Placeholder title="Needs earnings (financial statements) to estimate intrinsic value." />}
          </div>
          <div className="flex flex-col gap-2">
            <Eyebrow>Probability-weighted scenarios</Eyebrow>
            {sc ? <div className="grid gap-3 sm:grid-cols-3">{sc.map((s) => { const [cls, mt] = SCN[s.n]; return (
              <Card key={s.n} size="sm" className="bg-muted/40">
                <CardContent className="flex flex-col gap-2">
                  <div className="flex items-center justify-between"><span className={cn("text-sm font-semibold", cls)}>{s.n} case</span><Badge variant="secondary">{Math.round(s.pr * 100)}% probability</Badge></div>
                  <span className="text-xl font-semibold tabular-nums">Rs. {f2(s.v)}</span>
                  <span className={cn("text-sm font-medium", tone(s.pct))}>{sg(s.pct)}</span>
                  <Meter value={s.pr * 100} tone={mt} className="h-1.5" />
                </CardContent>
              </Card>); })}</div>
              : <Placeholder title="Needs earnings (financial statements) for bull, base and bear values." />}
          </div>
          <div className="flex flex-col gap-1">
            <Eyebrow>Risk & downside analytics</Eyebrow>
            <div className="grid gap-x-8 sm:grid-cols-2">
              <KV k="Annualised volatility" v={pc(f.vola * 100, 2)} /><KV k="Max expected drawdown" v={pc(f.dd * 100, 2)} tone="text-down" />
              <KV k="Risk-adjusted return" v={f.adj_pct == null ? "—" : pc(f.adj_pct, 2)} tone={f.adj_pct == null ? "" : tone(f.adj_pct)} />
              <KV k="Sharpe ratio proxy" v={f.sharpe == null ? "—" : nx(f.sharpe)} />
              <KV k="Support level" v={f.support == null ? "—" : `Rs. ${f2(f.support)}`} tone="text-up" />
              <KV k="Resistance level" v={f.resistance == null ? "—" : `Rs. ${f2(f.resistance)}`} tone="text-down" />
            </div>
          </div>
        </div>
      </Section>
    </div>
  );
}
const MUTED_BAR = "var(--muted-foreground)";

function StatisticalForecast({ d, rf, setRf }) {
  const [pe, setPe] = useState(null), [f, setF] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => { setPe(null); setF(undefined); }, [d.sym]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api(`/companies/${d.sym}/forecast?rf=${rf}${pe != null ? `&pe=${pe}` : ""}`).then((r) => live && (setF(r), setErr("")), (e) => live && setErr(e.message));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [d.sym, rf, pe]);
  if (err) return <Notice error>{err}</Notice>;
  if (!f) return <Loading label="Running simulation…" />;
  if (f.enough === false) return <Notice>Price history is still loading automatically ({f.bars} of {f.need} sessions needed for forecasts).</Notice>;
  return (<>
    <ForecastView f={f} />
    <Card size="sm" className="mx-auto w-full max-w-4xl">
      <CardContent>
        <Details label="Model assumptions">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="rf">Risk-free rate % (T-bill)</FieldLabel>
              <Input id="rf" type="number" value={rf} step=".5" onChange={(e) => setRf(+e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="pe">Target P/E ({d.sec})</FieldLabel>
              <Input id="pe" type="number" value={pe ?? f.pe} step=".5" onChange={(e) => setPe(+e.target.value || null)} />
            </Field>
          </FieldGroup>
          <FieldDescription className="mt-3">Base value = EPS (trailing 12 months) × (1 + 5%) × target P/E. Bull / Base / Bear = EPS growth +20% / +5% / −20% with multiple ×1.10 / ×1.00 / ×0.80, weighted 30 / 45 / 25. Risk-adjusted value = base value × (1 − min(30%, volatility ÷ 4)). Risk-adjusted return = risk-adjusted value ÷ price − 1. Sharpe proxy = (risk-adjusted return − risk-free rate) ÷ volatility. Max expected drawdown = average worst peak-to-trough fall across the simulated paths. Support / resistance = nearest 1-year swing low below / swing high above the price. Risk score = 40% volatility (cap 60%) + 30% one-year max drawdown (cap 50%) + 30% illiquidity (days to exit Rs. 1M, cap 30).</FieldDescription>
        </Details>
      </CardContent>
    </Card>
  </>);
}

export default function Forecast({ d }) {
  const [rf, setRf] = useState(9);
  return (
    <Tabs defaultValue="stat" className="items-center gap-4">
      <TabsList><TabsTrigger value="stat" className="px-4">Statistical model</TabsTrigger><TabsTrigger value="ai" className="px-4">AI model</TabsTrigger></TabsList>
      <TabsContent value="stat" className="flex w-full flex-col gap-4"><StatisticalForecast d={d} rf={rf} setRf={setRf} /></TabsContent>
      <TabsContent value="ai" className="flex w-full flex-col gap-4">
        <Suspense fallback={<Loading label="Loading AI model…" />}><AiForecast d={d} rf={rf} /></Suspense>
      </TabsContent>
    </Tabs>
  );
}
