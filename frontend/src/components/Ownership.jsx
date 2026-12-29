import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ArrowDown, ArrowUp, CornerDownRight, ExternalLink, Minus, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { api } from "../api";
import { big } from "../util";
import { Bars, Donut, PALETTE, tipFormatter } from "./chartkit";
import { Eyebrow, LoadingCards, Meter, Notice, Placeholder, Section, StatCard } from "./kit";

/* Ownership and control map, and quarter-on-quarter shareholder movements, from CSE largest-shareholder tables. */
const TYPE_COLOR = { listed: PALETTE[0], company: PALETTE[1], fund: PALETTE[2], institution: PALETTE[3], state: PALETTE[4],
  individual: "var(--warn)", nominee: "var(--muted-foreground)", other: "var(--border)", rest: "var(--muted)" };
const pct = (v, d = 2) => (v == null ? "—" : `${v.toFixed(d)}%`);
const pp = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)} pp`);
const day = (iso) => (iso ? new Date(iso.slice(0, 10) + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const short = (s) => s.split(".")[0];

const TypeBadge = ({ type, label }) => (
  <Badge variant="outline" className="gap-1.5 font-normal"><span className="size-2 rounded-full" style={{ background: TYPE_COLOR[type] }} />{label}</Badge>
);
const CompanyLink = ({ symbol, name, onOpen, className }) => (
  <Button variant="link" className={cn("h-auto p-0 text-left font-medium whitespace-normal", className)} onClick={() => onOpen?.(symbol)}>{name || short(symbol)}</Button>
);
const RelationBadge = ({ text }) => (
  <Badge variant={text.startsWith("Controls") ? "default" : text.startsWith("Significant") ? "secondary" : "outline"} className="whitespace-normal">{text}</Badge>
);

/* ---------- control map ---------- */
function OwnersTable({ rows, onOpen }) {
  const mx = Math.max(...rows.map((r) => r.pct ?? 0), 0.0001);
  return (
    <Table>
      <TableHeader><TableRow><TableHead className="w-8">#</TableHead><TableHead>Owner</TableHead><TableHead>Type</TableHead>
        <TableHead className="text-right">Shares</TableHead><TableHead className="w-44">Holding</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map((r, i) => (
        <TableRow key={r.key}>
          <TableCell className="text-muted-foreground">{i + 1}</TableCell>
          <TableCell className="whitespace-normal">
            {r.symbol ? <CompanyLink symbol={r.symbol} name={r.name} onOpen={onOpen} /> : <span className="font-medium">{r.name}</span>}
            {r.via.length > 0 && <div className="text-xs text-muted-foreground">via {r.via.join(", ")}</div>}
            {r.accounts.length > 1 && <div className="text-xs text-muted-foreground">{r.accounts.length} accounts combined</div>}
          </TableCell>
          <TableCell><TypeBadge type={r.type} label={r.type_label} /></TableCell>
          <TableCell className="text-right tabular-nums">{Math.round(r.shares).toLocaleString()}</TableCell>
          <TableCell>{r.pct == null ? "—" : <div className="flex flex-col gap-1"><span className="font-medium tabular-nums">{pct(r.pct)}</span><Meter value={r.pct} max={mx} tone="chart1" className="h-1.5" /></div>}</TableCell>
        </TableRow>))}
      </TableBody>
    </Table>
  );
}

function ControlMap({ o, onOpen }) {
  if (!o.owners.length) return <Placeholder title="No shareholder list stored for this company yet.">Lists come from the largest-shareholder table in the company's quarterly reports and fill in as reports are read.</Placeholder>;
  const largest = o.owners.find((r) => r.pct != null);
  const parts = o.mix.map((m) => ({ key: m.type, label: m.label, value: m.pct, color: TYPE_COLOR[m.type] }));
  return (<>
    {o.notes.map((n) => <Notice key={n}>{n}</Notice>)}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard label="Held by the largest holders" value={pct(o.top_pct, 1)} sub={`${o.owners.length} owners after combining accounts`} />
      <StatCard label="Largest owner" value={pct(largest?.pct, 1)} sub={largest?.name} />
      <StatCard label="Public holding" value={pct(o.public_pct, 1)} sub={o.public_holders ? `${o.public_holders.toLocaleString()} public shareholders` : o.public_pct == null ? "Not stated in the report" : "As stated in the report"} />
      <StatCard label="Shareholder lists stored" value={o.dates.length || (o.owners.length ? 1 : 0)} sub={o.as_of ? `Latest as at ${day(o.as_of)}` : "Undated"} />
    </div>
    <div className="grid gap-4 lg:grid-cols-3">
      <Section title={`Who owns ${o.name}`} description={`Largest shareholders${o.as_of ? ` as at ${day(o.as_of)}` : ""}. Accounts held through banks and brokers are combined under the real owner.`} className="lg:col-span-2">
        <OwnersTable rows={o.owners} onOpen={onOpen} />
      </Section>
      <div className="flex flex-col gap-4">
        <Section title="Ownership mix" description="Share held by each type of owner">
          <Donut parts={parts} center={pct(o.top_pct, 0)} sub="LARGEST HOLDERS" fmt={(v) => pct(v, 1)} height={180} />
          <div className="mt-2 flex flex-col gap-1.5 text-sm">
            {parts.map((p) => <div key={p.key} className="flex items-center justify-between gap-2"><span className="flex items-center gap-2"><span className="size-2.5 rounded-[2px]" style={{ background: p.color }} />{p.label}</span><span className="tabular-nums">{pct(p.value, 1)}</span></div>)}
          </div>
        </Section>
        <Section title="Controlled by" description="Listed companies among the largest holders">
          {o.parents.length ? <div className="flex flex-col gap-3">
            {o.parents.map((p) => (
              <Card key={p.symbol} size="sm" className="bg-muted/40">
                <CardContent className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2"><CompanyLink symbol={p.symbol} name={p.name} onOpen={onOpen} /><Badge variant="secondary">{pct(p.pct)}</Badge></div>
                  <RelationBadge text={p.relation} />
                  {p.above.map((a) => (
                    <div key={a.symbol} className="flex items-center gap-1.5 text-xs text-muted-foreground"><CornerDownRight className="size-3.5 rotate-180" />
                      held {pct(a.pct)} by <CompanyLink symbol={a.symbol} name={a.name} onOpen={onOpen} className="text-xs" /></div>))}
                </CardContent>
              </Card>))}
            {o.ultimate.length > 0 && <p className="text-xs text-muted-foreground">Ultimate listed parent (over 50% at each step): <span className="font-medium text-foreground">{o.ultimate[o.ultimate.length - 1].name}</span></p>}
          </div> : <Placeholder title="No listed company among the largest holders." />}
        </Section>
      </div>
    </div>
    <Section title="Stakes in other listed companies" description="Where this company appears among another listed company's largest holders, valued at that company's market value">
      {o.children.length ? <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Value of listed stakes (look-through)" value={`Rs. ${big(o.look_through)}`} sub={`${o.children.length} listed companies`} />
          <StatCard label="Own market value" value={o.mcap == null ? "—" : `Rs. ${big(o.mcap)}`} />
          <StatCard label={o.discount == null ? "Discount to listed stakes" : o.discount >= 0 ? "Holding discount" : "Premium to listed stakes"}
            value={o.discount == null ? "—" : pct(Math.abs(o.discount), 1)}
            sub={o.discount == null ? "" : o.discount >= 0 ? "Market value below the value of its listed stakes" : "Market value above the value of its listed stakes"} />
        </div>
        <Bars rows={o.children.filter((c) => c.value).slice(0, 10).map((c) => ({ name: short(c.symbol), value: c.value }))} vertical fmt={(v) => `Rs. ${big(v, 1)}`}
          label="Stake value" height={56 + Math.min(10, o.children.filter((c) => c.value).length) * 34} domain={[0, "auto"]} />
        <Table>
          <TableHeader><TableRow><TableHead>Company</TableHead><TableHead>Sector</TableHead><TableHead className="text-right">Stake</TableHead>
            <TableHead>Relation</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">As at</TableHead></TableRow></TableHeader>
          <TableBody>{o.children.map((c) => (
            <TableRow key={c.symbol}><TableCell className="whitespace-normal"><CompanyLink symbol={c.symbol} name={c.name} onOpen={onOpen} /></TableCell>
              <TableCell className="text-muted-foreground">{c.sector}</TableCell><TableCell className="text-right tabular-nums">{pct(c.pct)}</TableCell>
              <TableCell><RelationBadge text={c.relation} /></TableCell><TableCell className="text-right tabular-nums">{c.value == null ? "—" : `Rs. ${big(c.value)}`}</TableCell>
              <TableCell className="text-right text-muted-foreground">{day(c.as_of)}</TableCell></TableRow>))}
          </TableBody>
        </Table>
        <p className="text-xs text-muted-foreground">Only stakes large enough to appear in another company's top 20 are seen, and holdings through unlisted companies are not, so the look-through value is a lower bound.</p>
      </div> : <Placeholder title="Not found among other listed companies' largest holders." />}
    </Section>
    {o.group.length > 0 && (
      <Section title="Corporate group" description="Listed companies linked to this one through stakes of 20% or more, in either direction">
        <Table>
          <TableHeader><TableRow><TableHead>Company</TableHead><TableHead>Sector</TableHead><TableHead>Held by (within the group)</TableHead></TableRow></TableHeader>
          <TableBody>{o.group.map((g) => (
            <TableRow key={g.symbol}><TableCell className="whitespace-normal"><CompanyLink symbol={g.symbol} name={g.name} onOpen={onOpen} /></TableCell>
              <TableCell className="text-muted-foreground">{g.sector}</TableCell>
              <TableCell className="whitespace-normal text-sm">{g.held_by.length ? g.held_by.map((h) => `${h.name} ${pct(h.pct, 1)}`).join(" · ") : "—"}</TableCell></TableRow>))}
          </TableBody>
        </Table>
      </Section>
    )}
  </>);
}

/* ---------- movements ---------- */
const STATUS = {
  new: ["New in the list", "border-up/40 bg-up/10 text-up", Plus], up: ["Increased", "border-up/40 text-up", ArrowUp],
  down: ["Reduced", "border-down/40 text-down", ArrowDown], left: ["Left the list", "border-down/40 bg-down/10 text-down", X],
  same: ["No change", "text-muted-foreground", Minus],
};

function HoldersOverTime({ tl }) {
  const keys = tl.series.map((s, i) => ({ ...s, k: `h${i}` }));
  const config = Object.fromEntries(keys.map((s, i) => [s.k, { label: s.name.length > 28 ? s.name.slice(0, 27) + "…" : s.name, color: PALETTE[i % PALETTE.length] }]));
  const data = tl.dates.map((d, i) => Object.fromEntries([["date", d], ...keys.map((s) => [s.k, s.values[i]])]));
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: 300 }}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(d) => day(d).replace(/^\d+ /, "")} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v) => `${v}%`} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(d) => day(d)} formatter={tipFormatter(config, (v) => pct(v))} />} />
        <ChartLegend content={<ChartLegendContent className="flex-wrap" />} />
        {keys.map((s) => <Line key={s.k} dataKey={s.k} type="monotone" stroke={`var(--color-${s.k})`} strokeWidth={2} dot={{ r: 3, fill: `var(--color-${s.k})` }} connectNulls={false} isAnimationActive={false} />)}
      </LineChart>
    </ChartContainer>
  );
}

function Movements({ symbol, onOpen }) {
  const [range, setRange] = useState({ start: null, end: null }), [m, setM] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => { setRange({ start: null, end: null }); setM(undefined); }, [symbol]);
  useEffect(() => {
    let on = true;
    const q = range.start && range.end ? `?start=${range.start}&end=${range.end}` : "";
    api(`/ownership/${encodeURIComponent(symbol)}/movements${q}`).then((r) => { if (on) { setM(r); setErr(""); } }, (e) => on && setErr(e.message));
    return () => { on = false; };
  }, [symbol, range.start, range.end]);
  if (err) return <Notice error>{err}</Notice>;
  if (m === undefined) return <LoadingCards n={2} />;
  if (!m.enough) return <Placeholder title={`Needs at least two dated shareholder lists (${m.dates.length} stored).`}>Lists are read from each quarterly report, so movements appear once two quarters are stored for this company.</Placeholder>;
  const s = m.summary, newer = m.dates.filter((d) => d > m.start), older = m.dates.filter((d) => d < m.end);
  const pub = m.public.filter((p) => p.public_pct != null);
  return (<>
    <Card size="sm">
      <CardContent className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">Compare</span>
        <Select value={m.start} onValueChange={(v) => setRange({ start: v, end: m.end })}>
          <SelectTrigger className="w-40" aria-label="From date"><SelectValue /></SelectTrigger>
          <SelectContent>{older.map((d) => <SelectItem key={d} value={d}>{day(d)}</SelectItem>)}</SelectContent>
        </Select>
        <span className="text-muted-foreground">with</span>
        <Select value={m.end} onValueChange={(v) => setRange({ start: m.start, end: v })}>
          <SelectTrigger className="w-40" aria-label="To date"><SelectValue /></SelectTrigger>
          <SelectContent>{newer.map((d) => <SelectItem key={d} value={d}>{day(d)}</SelectItem>)}</SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">{m.dates.length} quarterly lists stored</span>
      </CardContent>
    </Card>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <StatCard label="New in the list" value={s.new} tone={s.new ? "text-up" : ""} />
      <StatCard label="Left the list" value={s.left} tone={s.left ? "text-down" : ""} />
      <StatCard label="Increased" value={s.up} tone={s.up ? "text-up" : ""} />
      <StatCard label="Reduced" value={s.down} tone={s.down ? "text-down" : ""} />
      <StatCard label="Held by the largest holders" value={pct(s.top_after, 1)} sub={`${pp(s.top_after - s.top_before)} since ${day(m.start)}`} />
    </div>
    <div className="grid gap-4 lg:grid-cols-3">
      <Section title="Largest holders over time" description="% held at each quarter by today's largest owners. A gap means the holder was not in that quarter's list." className="lg:col-span-2">
        <HoldersOverTime tl={m.timeline} />
      </Section>
      <div className="flex flex-col gap-4">
        <Section title="Change by owner type" description={`${day(m.start)} → ${day(m.end)}`}>
          {s.by_type.length ? s.by_type.map((t) => (
            <div key={t.type} className="flex items-center justify-between gap-2 border-b py-2 text-sm last:border-b-0">
              <span className="flex items-center gap-2"><span className="size-2.5 rounded-[2px]" style={{ background: TYPE_COLOR[t.type] }} />{t.label}</span>
              <span className={cn("font-medium tabular-nums", t.change_pp > 0 ? "text-up" : "text-down")}>{pp(t.change_pp)}</span></div>))
            : <p className="text-sm text-muted-foreground">No change in the mix of owner types.</p>}
        </Section>
        <Section title="Public holding" description="As stated in each report">
          {pub.length ? <Bars rows={pub.slice(-8).map((p) => ({ name: day(p.as_of).replace(/^\d+ /, ""), value: p.public_pct }))} fmt={(v) => pct(v, 1)} label="Public holding" height={180} domain={[0, "auto"]} />
            : <Placeholder title="These reports do not state the public holding." />}
        </Section>
      </div>
    </div>
    <Section title="Holder by holder" description={`${day(m.start)} → ${day(m.end)}. Judged on % held, so bonus issues and splits do not count as buying. "Left the list" means no longer among the largest holders, not necessarily a full sale.`}>
      <Table>
        <TableHeader><TableRow><TableHead>Holder</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Before</TableHead>
          <TableHead className="text-right">After</TableHead><TableHead className="text-right">Change</TableHead><TableHead className="text-right">Shares change</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>{m.rows.map((r) => { const [label, cls, Icon] = STATUS[r.status]; const ds = r.shares_after != null && r.shares_before != null ? r.shares_after - r.shares_before : null; return (
          <TableRow key={r.key}>
            <TableCell className="whitespace-normal">{r.symbol ? <CompanyLink symbol={r.symbol} name={r.name} onOpen={onOpen} /> : <span className="font-medium">{r.name}</span>}</TableCell>
            <TableCell><TypeBadge type={r.type} label={r.type_label} /></TableCell>
            <TableCell className="text-right tabular-nums">{pct(r.pct_before)}</TableCell>
            <TableCell className="text-right tabular-nums">{pct(r.pct_after)}</TableCell>
            <TableCell className={cn("text-right font-medium tabular-nums", r.change_pp > 0.01 ? "text-up" : r.change_pp < -0.01 ? "text-down" : "text-muted-foreground")}>{pp(r.change_pp)}</TableCell>
            <TableCell className="text-right text-muted-foreground tabular-nums">{ds == null ? "—" : `${ds > 0 ? "+" : ""}${Math.round(ds).toLocaleString()}`}</TableCell>
            <TableCell><Badge variant="outline" className={cn("gap-1", cls)}><Icon />{label}</Badge></TableCell>
          </TableRow>); })}
        </TableBody>
      </Table>
    </Section>
  </>);
}

/* ---------- market-wide groups ---------- */
const discountText = (d) => (d == null ? "—" : d >= 0 ? `${d.toFixed(1)}% discount` : `${Math.abs(d).toFixed(1)}% premium`);

/* Side panel for one holding company: what it has invested in first, then who owns it. */
function GroupQuickView({ symbol, onClose }) {
  const [o, setO] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => {
    if (!symbol) return undefined;
    let on = true; setO(undefined); setErr("");
    api(`/ownership/${encodeURIComponent(symbol)}`).then((r) => on && setO(r), (e) => on && setErr(e.message));
    return () => { on = false; };
  }, [symbol]);
  const open = (s, tab) => { onClose(); go(["company", s, tab]); };
  const owners = (o?.owners || []).filter((r) => r.pct != null).slice(0, 5);
  return (
    <Sheet open={!!symbol} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle className="pr-6 text-lg">{o?.name || short(symbol || "")}</SheetTitle>
          <SheetDescription>Listed companies it has invested in, from their largest-shareholder tables</SheetDescription>
        </SheetHeader>
        {err ? <div className="p-4"><Notice error>{err}</Notice></div> : o === undefined ? <div className="p-4"><LoadingCards n={2} /></div> : (
          <div className="flex flex-col gap-5 p-4">
            <div className="grid grid-cols-3 gap-2">
              <StatCard label="Value of listed stakes" value={o.look_through ? `Rs. ${big(o.look_through, 1)}` : "—"} valueClassName="text-sm"
                sub={`${o.children.length} companies · ${o.children.filter((c) => (c.pct || 0) > 50).length} controlled`} />
              <StatCard label="Own market value" value={o.mcap == null ? "—" : `Rs. ${big(o.mcap, 1)}`} valueClassName="text-sm" />
              <StatCard label={o.discount == null || o.discount >= 0 ? "Holding discount" : "Premium"} value={o.discount == null ? "—" : pct(Math.abs(o.discount), 1)} valueClassName="text-sm"
                sub={o.discount == null ? "" : o.discount >= 0 ? "Below its stakes' value" : "Above its stakes' value"} />
            </div>

            <div className="flex flex-col gap-2">
              <Eyebrow>Invested in</Eyebrow>
              {o.children.length ? o.children.map((c) => (
                <Button key={c.symbol} variant="outline" className="h-auto flex-col items-stretch gap-1.5 px-3 py-2.5 text-left whitespace-normal" onClick={() => open(c.symbol, "ownership")}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 flex-col"><span className="font-medium">{c.name}</span><span className="text-xs font-normal text-muted-foreground">{c.sector} · as at {day(c.as_of)}</span></span>
                    <span className="flex shrink-0 flex-col items-end"><span className="font-semibold tabular-nums">{pct(c.pct)}</span>
                      <span className="text-xs font-normal text-muted-foreground tabular-nums">{c.value == null ? "value n/a" : `Rs. ${big(c.value)}`}</span></span>
                  </span>
                  <span className="flex items-center gap-2"><RelationBadge text={c.relation} />
                    {c.value && o.look_through ? <Meter value={c.value} max={o.look_through} tone="chart1" className="h-1.5 flex-1" /> : null}</span>
                </Button>
              )) : <Placeholder title="Not found among other listed companies' largest holders." />}
            </div>

            <div className="flex flex-col gap-2">
              <Eyebrow>Owned by</Eyebrow>
              {owners.length ? <div>
                {owners.map((r) => (
                  <div key={r.key} className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-b-0">
                    <span className="flex min-w-0 flex-col">
                      {r.symbol ? <CompanyLink symbol={r.symbol} name={r.name} onOpen={(s) => open(s, "ownership")} /> : <span className="truncate">{r.name}</span>}
                      <span className="text-xs text-muted-foreground">{r.type_label}</span>
                    </span>
                    <span className="font-medium tabular-nums">{pct(r.pct)}</span>
                  </div>))}
                {o.ultimate.length > 0 && <p className="pt-2 text-xs text-muted-foreground">Ultimate listed parent: <span className="font-medium text-foreground">{o.ultimate[o.ultimate.length - 1].name}</span></p>}
              </div> : <p className="text-sm text-muted-foreground">No shareholder list stored for this company yet.</p>}
            </div>
          </div>
        )}
        <SheetFooter className="border-t"><Button onClick={() => open(symbol, "ownership")} disabled={!symbol}><ExternalLink />Open full ownership map</Button></SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function Groups({ onOpen }) {
  const [g, setG] = useState(undefined), [err, setErr] = useState(""), [sel, setSel] = useState(null);
  useEffect(() => { api("/ownership/groups?limit=40").then(setG, (e) => setErr(e.message)); }, []);
  if (err) return <Notice error>{err}</Notice>;
  if (g === undefined) return <LoadingCards n={2} />;
  if (!g.groups.length) return <Placeholder title="No links between listed companies found yet.">They appear as quarterly shareholder lists are read.</Placeholder>;
  return (<>
    <Section title="Listed holding companies" description={`Listed companies that own stakes in other listed companies, by the market value of those stakes. Built from ${g.companies_with_snapshots} companies' recent shareholder lists (${g.links} links). Click a company to see what it has invested in.`}>
      <Bars rows={g.groups.slice(0, 10).map((r) => ({ name: short(r.symbol), value: r.look_through }))} vertical fmt={(v) => `Rs. ${big(v, 1)}`} label="Value of listed stakes" height={56 + Math.min(10, g.groups.length) * 34} domain={[0, "auto"]} />
      <Table className="mt-4">
        <TableHeader><TableRow><TableHead>Holding company</TableHead><TableHead className="text-right">Listed stakes</TableHead><TableHead className="text-right">Value of stakes</TableHead>
          <TableHead className="text-right">Own market value</TableHead><TableHead className="text-right">Discount / premium</TableHead><TableHead>Largest stakes</TableHead></TableRow></TableHeader>
        <TableBody>{g.groups.map((r) => (
          <TableRow key={r.symbol} className={cn("cursor-pointer", sel === r.symbol && "bg-muted")} onClick={() => setSel(r.symbol)}>
            <TableCell className="whitespace-normal"><span className="font-medium">{r.name}</span><div className="text-xs text-muted-foreground">{r.sector}</div></TableCell>
            <TableCell className="text-right tabular-nums">{r.stakes}{r.controls ? <div className="text-xs text-muted-foreground">{r.controls} controlled</div> : null}</TableCell>
            <TableCell className="text-right tabular-nums">Rs. {big(r.look_through)}</TableCell>
            <TableCell className="text-right tabular-nums">{r.mcap == null ? "—" : `Rs. ${big(r.mcap)}`}</TableCell>
            <TableCell className="text-right">{r.discount == null ? "—" : <Badge variant="outline" className="tabular-nums">{discountText(r.discount)}</Badge>}</TableCell>
            <TableCell className="text-xs whitespace-normal text-muted-foreground">{r.top.map((t) => `${short(t.symbol)} ${pct(t.pct, 1)}`).join(" · ")}</TableCell>
          </TableRow>))}
        </TableBody>
      </Table>
      <p className="mt-3 text-xs text-muted-foreground">Discount = how far the holding company's own market value sits below the value of the listed stakes it is seen to hold. Only top-20 stakes are visible, so values are lower bounds and companies with large unlisted businesses can show big premiums.</p>
    </Section>
    <GroupQuickView symbol={sel} onClose={() => setSel(null)} />
  </>);
}

export default function Ownership({ symbol, onOpen }) {
  const [o, setO] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => {
    let on = true; setO(undefined); setErr("");
    api(`/ownership/${encodeURIComponent(symbol)}`).then((r) => on && setO(r), (e) => on && setErr(e.message));
    return () => { on = false; };
  }, [symbol]);
  return (
    <Tabs defaultValue="map" className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList><TabsTrigger value="map" className="px-4">Control map</TabsTrigger><TabsTrigger value="moves" className="px-4">Movements</TabsTrigger><TabsTrigger value="groups" className="px-4">Groups</TabsTrigger></TabsList>
        <Eyebrow>From the largest-shareholder tables in CSE quarterly reports</Eyebrow>
      </div>
      <TabsContent value="map" className="flex flex-col gap-4">
        {err ? <Notice error>{err}</Notice> : o === undefined ? <LoadingCards n={3} /> : <ControlMap o={o} onOpen={onOpen} />}
      </TabsContent>
      <TabsContent value="moves" className="flex flex-col gap-4"><Movements symbol={symbol} onOpen={onOpen} /></TabsContent>
      <TabsContent value="groups" className="flex flex-col gap-4"><Groups onOpen={onOpen} /></TabsContent>
    </Tabs>
  );
}
