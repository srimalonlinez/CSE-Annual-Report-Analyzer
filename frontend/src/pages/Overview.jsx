import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { api } from "../api";
import { useAppData } from "../AppData";
import { Bars, DOWN, MUTED, UP, WARN } from "../components/chartkit";
import { Eyebrow, KV, LoadingCards, Meter, Notice, PageHeader, Section } from "../components/kit";
import { MarketBadge } from "../components/shell/AppSidebar";
import { big, f2, nx, sg, tone } from "../util";

const heat = (p) => (p == null ? "bg-muted/40" : p >= 1 ? "bg-up/30" : p > 0 ? "bg-up/15" : p <= -1 ? "bg-down/30" : p < 0 ? "bg-down/15" : "bg-muted/40");
const time = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric" }) : "");

function IndexCard({ name, ix }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between"><Eyebrow>{name}</Eyebrow>
          {ix && <Badge variant="outline" className={cn("tabular-nums", ix.change_pct >= 0 ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down")}>{sg(ix.change_pct)}</Badge>}</div>
        {ix ? <>
          <div className="text-2xl font-semibold tabular-nums">{f2(ix.value)}</div>
          <div className={cn("text-sm tabular-nums", tone(ix.change))}>{ix.change >= 0 ? "+" : ""}{f2(ix.change)} today</div>
          {ix.low != null && ix.high != null && ix.high > ix.low && <>
            <Meter value={ix.value - ix.low} max={ix.high - ix.low} tone="chart1" className="h-1.5" />
            <div className="flex justify-between text-xs text-muted-foreground tabular-nums"><span>Low {f2(ix.low)}</span><span>High {f2(ix.high)}</span></div>
          </>}
        </> : <p className="text-sm text-muted-foreground">Not available from the CSE feed right now.</p>}
      </CardContent>
    </Card>
  );
}

function MoversTable({ rows }) {
  if (!rows.length) return <p className="py-4 text-sm text-muted-foreground">No trades yet.</p>;
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Company</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">Change</TableHead><TableHead className="text-right">Turnover</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map((r) => (
        <TableRow key={r.symbol} className="cursor-pointer" onClick={() => go(["company", r.symbol])}>
          <TableCell className="max-w-56"><div className="truncate font-medium">{r.name}</div><div className="truncate text-xs text-muted-foreground">{r.symbol.split(".")[0]} · {r.sector}</div></TableCell>
          <TableCell className="text-right tabular-nums">{f2(r.price)}</TableCell>
          <TableCell className={cn("text-right font-medium tabular-nums", tone(r.change_pct))}>{sg(r.change_pct)}</TableCell>
          <TableCell className="text-right tabular-nums">Rs. {big(r.turnover)}</TableCell>
        </TableRow>))}
      </TableBody>
    </Table>
  );
}

export default function Overview() {
  const { market: cached, cos } = useAppData();
  const [m, setM] = useState(cached), [err, setErr] = useState("");
  useEffect(() => { api("/market/overview").then(setM, (e) => setErr(e.message)); }, []);
  useEffect(() => { if (cached) setM(cached); }, [cached]);
  const ours = useMemo(() => new Set(cos.map((c) => c.sector)), [cos]);
  if (err && !m) return <Notice error>{err}</Notice>;
  if (!m) return <LoadingCards n={6} />;
  const d = m.daily, b = m.breadth;
  const fshare = d?.foreign_holding_value && d?.total_holding_value ? (d.foreign_holding_value / d.total_holding_value) * 100 : null;
  return (<>
    <PageHeader title="Market overview" description={`Colombo Stock Exchange${m.today?.at ? ` · prices as at ${time(m.today.at)}` : ""}`} actions={<MarketBadge market={m} />} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <IndexCard name="All Share Price Index (ASPI)" ix={m.indices.aspi} />
      <IndexCard name="S&P Sri Lanka 20" ix={m.indices.snp} />
      <Card size="sm"><CardContent className="flex flex-col gap-1">
        <Eyebrow>Today's trading</Eyebrow>
        <div className="text-2xl font-semibold tabular-nums">{m.today ? `Rs. ${big(m.today.turnover)}` : "—"}</div>
        <p className="text-sm text-muted-foreground">turnover</p>
        <KV k="Shares traded" v={m.today ? big(m.today.volume, 1) : "—"} /><KV k="Trades" v={m.today ? m.today.trades?.toLocaleString() : "—"} />
      </CardContent></Card>
      <Card size="sm"><CardContent className="flex flex-col gap-1">
        <Eyebrow>Market valuation{d?.date ? ` · ${day(d.date)}` : ""}</Eyebrow>
        <div className="text-2xl font-semibold tabular-nums">{d?.mcap ? `Rs. ${big(d.mcap)}` : "—"}</div>
        <p className="text-sm text-muted-foreground">total market value</p>
        <div className="grid grid-cols-3 gap-2 pt-1 text-sm">
          <div><div className="text-xs text-muted-foreground">P/E</div><div className="font-medium tabular-nums">{nx(d?.pe)}</div></div>
          <div><div className="text-xs text-muted-foreground">P/BV</div><div className="font-medium tabular-nums">{nx(d?.pbv)}</div></div>
          <div><div className="text-xs text-muted-foreground">Div. yield</div><div className="font-medium tabular-nums">{d?.dy == null ? "—" : `${nx(d.dy)}%`}</div></div>
        </div>
      </CardContent></Card>
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      <Section title="Market breadth" description={`${b.up + b.down + b.flat} companies traded · ${b.untraded} did not trade`}>
        <Bars rows={[{ name: "Advancing", value: b.up }, { name: "Declining", value: b.down }, { name: "Unchanged", value: b.flat }, { name: "No trades", value: b.untraded }]}
          label="Companies" color={(r) => ({ Advancing: UP, Declining: DOWN, Unchanged: WARN }[r.name] || MUTED)} height={200} domain={[0, "auto"]} />
      </Section>
      <Section title="Foreign investors" description={d?.date ? `Equity trades on ${day(d.date)}` : "Latest session"}>
        {d?.foreign_buy != null ? <>
          <Bars rows={[{ name: "Bought", value: d.foreign_buy }, { name: "Sold", value: d.foreign_sell }]} vertical fmt={(v) => `Rs. ${big(v, 1)}`}
            label="Value" color={(r) => (r.name === "Bought" ? UP : DOWN)} height={130} domain={[0, "auto"]} />
          <KV k="Net foreign flow" v={`${d.foreign_net >= 0 ? "+" : "−"}Rs. ${big(Math.abs(d.foreign_net))}`} tone={tone(d.foreign_net)} />
          {fshare != null && <KV k="Foreign share of shares held in CDS (by value)" v={`${fshare.toFixed(1)}%`} />}
        </> : <p className="text-sm text-muted-foreground">Not available from the CSE feed right now.</p>}
      </Section>
    </div>

    <Section title="Sectors today" description="S&P/CSE sector indices. Green rose, red fell; darker means a move of 1% or more.">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {[...m.sector_indices].sort((x, y) => (y.change_pct ?? -99) - (x.change_pct ?? -99)).map((s) => {
          const link = ours.has(s.name);
          return (
            <Button key={s.index} variant="ghost" disabled={!link} onClick={() => go(["screener", s.name])}
              className={cn("flex h-auto flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left whitespace-normal disabled:opacity-100", heat(s.change_pct))}>
              <span className="w-full truncate text-sm font-medium">{s.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{f2(s.value)}</span>
              <span className={cn("text-sm font-semibold tabular-nums", tone(s.change_pct))}>{sg(s.change_pct)}</span>
            </Button>
          );
        })}
      </div>
    </Section>

    <div className="grid gap-4 lg:grid-cols-5">
      <Section title="Top movers" className="lg:col-span-3" description="Gainers and losers need at least Rs. 500k traded today">
        <Tabs defaultValue="gainers" className="gap-3">
          <TabsList><TabsTrigger value="gainers">Gainers</TabsTrigger><TabsTrigger value="losers">Losers</TabsTrigger><TabsTrigger value="active">Most active</TabsTrigger></TabsList>
          <TabsContent value="gainers"><MoversTable rows={m.movers.gainers} /></TabsContent>
          <TabsContent value="losers"><MoversTable rows={m.movers.losers} /></TabsContent>
          <TabsContent value="active"><MoversTable rows={m.movers.active} /></TabsContent>
        </Tabs>
      </Section>
      <Section title="Turnover by sector" className="lg:col-span-2" description="Today, from company trades">
        <Bars rows={m.sectors.filter((s) => s.turnover > 0).sort((x, y) => y.turnover - x.turnover).slice(0, 10).map((s) => ({ name: s.sector.length > 16 ? s.sector.slice(0, 15) + "…" : s.sector, value: s.turnover }))}
          vertical fmt={(v) => big(v, 1)} label="Turnover" height={380} domain={[0, "auto"]} />
      </Section>
    </div>
  </>);
}
