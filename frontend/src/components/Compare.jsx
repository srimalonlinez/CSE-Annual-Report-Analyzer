import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { Check, Plus, TriangleAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { big, f2 } from "../util";
import { PALETTE, tipFormatter } from "./chartkit";
import { Loading, LoadingCards, Notice, Section, Segmented } from "./kit";

/* Peer comparison: the open company against up to four others, ranked within each company's own sector. */
const MAX = 5;
const SIZES = { "Rs. 1M": 1e6, "Rs. 5M": 5e6, "Rs. 25M": 25e6 };
const TONE = { good: "bg-up/12", bad: "bg-down/12" };

export function show(fmt, v) {
  if (v == null || Number.isNaN(v)) return "—";
  switch (fmt) {
    case "rs": return "Rs. " + f2(v);
    case "big": return "Rs. " + big(v);
    case "ret": return (v > 0 ? "+" : "") + v.toFixed(1) + "%";
    case "pct": return v.toFixed(1) + "%";
    case "pct0": return v.toFixed(0) + "%";
    case "days": return v < 0.1 ? "< 0.1" : v >= 1000 ? "1,000+" : v.toFixed(1);
    case "int": return String(Math.round(v));
    default: return v.toFixed(2);
  }
}
const short = (sym) => sym.split(".")[0];
const day = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" });
function periodText(c) {
  const p = c.periods || {};
  if (!p.latest) return "No statements stored yet";
  if (p.stale) return `Statements too old to compare (${p.latest})`;
  const full = p.full_year && p.full_year !== p.latest ? ` · full year ${p.full_year}` : "";
  return `Statements: ${p.latest}${p.latest_kind === "quarter" ? " quarter" : ""}${full}`;
}

function AddCompany({ cos, exclude, onAdd, disabled }) {
  const [open, setOpen] = useState(false);
  const pool = useMemo(() => cos.filter((c) => !exclude.includes(c.symbol)), [cos, exclude]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled} aria-label="Add a company to compare">
          <Plus />{disabled ? `Up to ${MAX} companies` : "Add company"}</Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command filter={(value, search) => (value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Search company or symbol…" />
          <CommandList>
            <CommandEmpty>No company found.</CommandEmpty>
            <CommandGroup>
              {pool.map((c) => (
                <CommandItem key={c.symbol} value={`${c.name} ${c.symbol}`} onSelect={() => { onAdd(c.symbol); setOpen(false); }}>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate">{c.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{short(c.symbol)} · {c.sector}</span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function PerfChart({ chart, companies, colorOf }) {
  const keys = companies.map((c, i) => ({ c, key: `s${i}` }));
  const config = Object.fromEntries(keys.map(({ c, key }) => [key, { label: short(c.symbol), color: colorOf(c.symbol) }]));
  const data = useMemo(() => chart.dates.map((d, i) => Object.fromEntries([["date", d], ...keys.map(({ c, key }) => [key, chart.series[c.symbol]?.[i] ?? null])])),
    [chart, companies]); // eslint-disable-line react-hooks/exhaustive-deps
  if (chart.dates.length < 2) return <Notice>Not enough price history for this period yet.</Notice>;
  const last = data[data.length - 1];
  return (<>
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: 280 }}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={40} tickFormatter={day} />
        <YAxis tickLine={false} axisLine={false} width={44} domain={["auto", "auto"]} tickFormatter={(v) => v.toFixed(0)} />
        <ReferenceLine y={100} stroke="var(--muted-foreground)" />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => day(v)}
          formatter={tipFormatter(config, (v) => (v == null ? "—" : `${v >= 100 ? "+" : ""}${(v - 100).toFixed(1)}%`))} />} />
        {keys.map(({ key }) => <Line key={key} dataKey={key} type="monotone" stroke={`var(--color-${key})`} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />)}
      </LineChart>
    </ChartContainer>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span className="text-muted-foreground">Change over the period</span>
      {keys.map(({ c, key }) => { const v = last[key]; return (
        <span key={key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px]" style={{ background: colorOf(c.symbol) }} />{short(c.symbol)}
          <span className={cn("font-medium tabular-nums", v == null ? "" : v >= 100 ? "text-up" : "text-down")}>{v == null ? "—" : `${v >= 100 ? "+" : ""}${(v - 100).toFixed(1)}%`}</span></span>); })}
    </div>
  </>);
}

export default function Compare({ base, cos, onOpen }) {
  const [sel, setSel] = useState([base]), [peers, setPeers] = useState(null), [period, setPeriod] = useState("6M"), [size, setSize] = useState("Rs. 1M");
  const [data, setData] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const pal = useRef({});   // symbol -> colour index, kept while a company stays selected
  const names = useMemo(() => Object.fromEntries(cos.map((c) => [c.symbol, c.name])), [cos]);
  const sector = cos.find((c) => c.symbol === base)?.sector;

  useEffect(() => {   // a new company: start from its closest peers in the sector
    let on = true;
    pal.current = {}; setSel([base]); setPeers(null); setData(null); setErr("");
    api(`/compare/peers/${encodeURIComponent(base)}?n=8`).then(
      (r) => { if (on) { setPeers(r.peers); setSel([base, ...r.peers.slice(0, 3).map((p) => p.symbol)]); } },
      (e) => { if (on) { setErr(e.message); setPeers([]); } });
    return () => { on = false; };
  }, [base]);

  const key = sel.join(","), ready = peers !== null;
  useEffect(() => {
    if (!ready) return undefined;
    let on = true;
    setBusy(true);
    api(`/compare?symbols=${encodeURIComponent(key)}&period=${period}`)
      .then((r) => { if (on) { setData(r); setErr(""); } }, (e) => on && setErr(e.message))
      .finally(() => on && setBusy(false));
    return () => { on = false; };
  }, [key, period, ready]);

  const colorOf = (s) => {
    if (!sel.includes(s)) return "var(--muted-foreground)";
    const p = pal.current;
    if (p[s] == null) {
      const used = new Set(sel.map((x) => p[x]).filter((x) => x != null));
      let i = 0;
      while (used.has(i) && i < PALETTE.length - 1) i++;
      p[s] = i;
    }
    return PALETTE[p[s]];
  };
  const add = (s) => setSel((x) => (x.includes(s) || x.length >= MAX ? x : [...x, s]));
  const remove = (s) => { delete pal.current[s]; setSel((x) => x.filter((y) => y !== s)); };

  const view = useMemo(() => {
    if (!data) return null;
    const cs = data.companies, groups = [], hidden = [];
    for (const m of data.metrics) {
      if (cs.every((c) => c.values[m.key] == null)) { hidden.push(m.label); continue; }
      let g = groups.find((x) => x.name === m.group);
      if (!g) groups.push((g = { name: m.group, rows: [] }));
      g.rows.push(m);
    }
    const notes = [...new Set(cs.flatMap((c) => c.notes || []))];
    return { cs, groups, hidden, notes, st: data.sectors[cs[0].sector] || {}, sec: cs[0].sector };
  }, [data]);

  const scale = data ? SIZES[size] / data.assumptions.exit_size : 1;
  const value = (m, v) => show(m.fmt, m.key === "exit_days" && v != null ? v * scale : v);
  const sugg = (peers || []).filter((p) => !sel.includes(p.symbol));

  return (<>
    <Section title="Compare with peers" description={`Suggestions come from the same sector${sector ? ` (${sector})` : ""}, closest in market value first. Up to ${MAX} companies.`}
      action={busy && data && <span className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner />Updating…</span>}>
      <div className="flex flex-wrap items-center gap-2">
        {sel.map((s, i) => (
          <Badge key={s} variant="outline" className="h-7 gap-2 pr-1 pl-2.5 text-sm">
            <span className="size-2.5 rounded-full" style={{ background: colorOf(s) }} />{names[s] || s}
            {i === 0 ? <span className="pr-1.5 text-xs font-normal text-muted-foreground">this company</span>
              : <Button variant="ghost" size="icon-xs" className="rounded-full" onClick={() => remove(s)} aria-label={`Remove ${names[s] || s}`}><X /></Button>}
          </Badge>
        ))}
        <AddCompany cos={cos} exclude={sel} onAdd={add} disabled={sel.length >= MAX} />
      </div>
      {sugg.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">Suggested:</span>
          {sugg.map((p) => <Button key={p.symbol} variant="secondary" size="xs" onClick={() => add(p.symbol)} disabled={sel.length >= MAX}><Plus />{p.name}</Button>)}
        </div>
      )}
    </Section>

    {err && <Notice error>{err}</Notice>}
    {!view ? (!err && <LoadingCards n={2} />) : <>
      <Section title="Price performance" description="Rebased to 100 at the start of the period. Days without a trade keep the last traded price."
        action={<Segmented value={period} onChange={setPeriod} options={["3M", "6M", "1Y"]} label="Period" />}>
        <PerfChart chart={data.chart} companies={view.cs} colorOf={colorOf} />
      </Section>

      <Section title="Side by side" description="Green and red show where each company ranks within its own sector. Hover over a measure to see how it is worked out.">
        <Table className="text-[13px] tabular-nums [&_td]:px-1.5 [&_th]:px-1.5">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="min-w-32 align-bottom whitespace-normal">Measure</TableHead>
              {view.cs.map((c) => (
                <TableHead key={c.symbol} className="h-auto min-w-24 py-2 text-right align-bottom whitespace-normal">
                  <div className="flex flex-col items-end gap-0.5">
                    <Button variant="link" size="sm" className="h-auto gap-1.5 p-0 font-semibold" onClick={() => onOpen?.(c.symbol)}>
                      <span className="size-2.5 rounded-full" style={{ background: colorOf(c.symbol) }} />{short(c.symbol)}</Button>
                    <span className="max-w-28 truncate text-xs font-normal text-muted-foreground" title={c.name}>{c.name}</span>
                    {c.sector !== view.sec && <span className="text-xs font-normal text-muted-foreground">{c.sector}</span>}
                    <span className="max-w-28 text-xs font-normal text-muted-foreground">{periodText(c)}</span>
                    {c.checks?.length > 0 && (
                      <Tooltip><TooltipTrigger asChild><Badge variant="outline" className="border-warn/40 text-warn"><TriangleAlert />Data check</Badge></TooltipTrigger>
                        <TooltipContent className="max-w-72">{c.checks.join("; ")}</TooltipContent></Tooltip>)}
                  </div>
                </TableHead>
              ))}
              <TableHead className="h-auto min-w-24 py-2 text-right align-bottom whitespace-normal">
                <div className="flex flex-col items-end gap-0.5"><span className="font-semibold">Sector median</span>
                  <span className="text-xs font-normal text-muted-foreground">{view.sec} · {view.st.companies} companies</span></div>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.groups.map((g) => (
              <Fragment key={g.name}>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableCell colSpan={view.cs.length + 2} className="py-1.5">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{g.name}</span>
                      {g.name === "Liquidity" && <Segmented value={size} onChange={setSize} options={Object.keys(SIZES)} label="Position size" />}
                    </div>
                  </TableCell>
                </TableRow>
                {g.rows.map((m) => (
                  <TableRow key={m.key}>
                    <TableCell className="whitespace-normal">
                      <Tooltip><TooltipTrigger asChild><span className="cursor-help border-b border-dotted border-muted-foreground">{m.key === "exit_days" ? `Days to sell ${size}` : m.label}</span></TooltipTrigger>
                        <TooltipContent className="max-w-72">{m.help}</TooltipContent></Tooltip>
                    </TableCell>
                    {view.cs.map((c) => { const r = c.ranks?.[m.key]; return (
                      <TableCell key={c.symbol} className={cn("text-right", TONE[r?.tone])}>
                        <div className="font-medium">{value(m, c.values[m.key])}</div>
                        {r && <div className="text-xs text-muted-foreground" title={`Rank ${r.rank} of ${r.of} in ${c.sector} (companies with this figure)`}>{r.rank} of {r.of}</div>}
                      </TableCell>); })}
                    <TableCell className="text-right text-muted-foreground">
                      <div>{m.key === "price" ? "—" : value(m, view.st.median?.[m.key])}</div>
                      {view.st.count?.[m.key] > 0 && m.key !== "price" && <div className="text-xs">{view.st.count[m.key]} with data</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
        <div className="mt-4 flex flex-col gap-2 text-xs text-muted-foreground">
          <p>Colours compare each company with the other companies in its own sector that have the figure: green is the top third, red the bottom third, and fewer than three companies get no colour. Market value, beta, ownership and board size are not coloured.</p>
          <p>{view.st.with_statements} of {view.st.companies} companies in {view.sec} have recent financial statements stored. P/E, return on equity and EV/EBITDA need a full year of results (four quarters or an annual report), so they fill in as reports are read.</p>
          {view.hidden.length > 0 && <p>No figures yet for these companies: {view.hidden.join(", ")}.</p>}
          {view.notes.map((n) => <p key={n}>{n}</p>)}
          {view.cs.filter((c) => c.checks?.length).map((c) => <p key={c.symbol} className="text-warn">{short(c.symbol)}: {c.checks.join("; ")}</p>)}
          <p>Prices up to {day(data.as_of)}. Figures are recalculated every 5 minutes.</p>
        </div>
      </Section>
    </>}
  </>);
}
