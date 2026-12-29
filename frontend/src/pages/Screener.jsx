import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3, Download, Plus, Save, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { api } from "../api";
import { useAppData } from "../AppData";
import { show } from "../components/Compare";
import CompanyQuickView, { AnalysisMenu } from "../components/CompanyQuickView";
import { ANALYSES } from "@/lib/analysis";
import { Eyebrow, LoadingCards, Notice, PageHeader, Placeholder } from "../components/kit";
import { f2, sg, tone } from "../util";

const DEFAULT_COLS = ["mcap", "ret_3m", "ret_1y", "vol_1y", "turnover", "pe", "pb", "div_yield", "net_margin"];
const SAVED = "screener-saved", COLS = "screener-columns";
const TONE = { good: "bg-up/12", bad: "bg-down/12" };
const PRESETS = [
  { name: "Most liquid", filters: [], sort: { key: "turnover", dir: -1 } },
  { name: "Large companies", filters: [{ key: "mcap", op: ">=", value: "10000" }], sort: { key: "mcap", dir: -1 } },
  { name: "Below book value", filters: [{ key: "pb", op: "<=", value: "1" }], sort: { key: "pb", dir: 1 } },
  { name: "Dividend payers", filters: [{ key: "div_yield", op: ">=", value: "4" }], sort: { key: "div_yield", dir: -1 } },
  { name: "3-month momentum", filters: [{ key: "ret_3m", op: ">=", value: "10" }, { key: "traded_pct", op: ">=", value: "80" }], sort: { key: "ret_3m", dir: -1 } },
  { name: "Steady prices", filters: [{ key: "vol_1y", op: "<=", value: "25" }, { key: "traded_pct", op: ">=", value: "80" }], sort: { key: "vol_1y", dir: 1 } },
];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
/* Rupee measures are typed in millions. */
const scale = (m) => (m?.fmt === "big" ? 1e6 : 1);

export default function Screener({ sector: sectorArg }) {
  const { bySymbol } = useAppData();
  const [data, setData] = useState(null), [err, setErr] = useState("");
  const [sector, setSector] = useState(sectorArg || "All"), [q, setQ] = useState(""), [onlyFin, setOnlyFin] = useState(false);
  const [filters, setFilters] = useState([]), [sort, setSort] = useState({ key: "mcap", dir: -1 });
  const [preview, setPreview] = useState(null);
  const [cols, setCols] = useState(() => load(COLS, DEFAULT_COLS)), [saved, setSaved] = useState(() => load(SAVED, [])), [limit, setLimit] = useState(100);
  useEffect(() => { api("/screener").then(setData, (e) => setErr(e.message)); }, []);
  useEffect(() => { setSector(sectorArg || "All"); }, [sectorArg]);
  useEffect(() => { localStorage.setItem(COLS, JSON.stringify(cols)); }, [cols]);

  const metrics = data?.metrics || [];
  const mby = useMemo(() => Object.fromEntries(metrics.map((m) => [m.key, m])), [metrics]);
  const sectors = useMemo(() => [...new Set((data?.rows || []).map((r) => r.sector))].sort(), [data]);
  const groups = useMemo(() => metrics.reduce((a, m) => ((a[m.group] ||= []).push(m), a), {}), [metrics]);

  const rows = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    const active = filters.filter((f) => f.key && f.value !== "" && !Number.isNaN(+f.value));
    const val = (r, k) => (k === "change_pct" ? bySymbol[r.symbol]?.change_pct : k === "name" ? r.name : r.values[k]);
    const out = data.rows.filter((r) => (sector === "All" || r.sector === sector) && (!onlyFin || r.has_statements)
      && (!t || r.name.toLowerCase().includes(t) || r.symbol.toLowerCase().includes(t))
      && active.every((f) => { const v = r.values[f.key], x = +f.value * scale(mby[f.key]); return v != null && (f.op === ">=" ? v >= x : v <= x); }));
    return out.sort((a, b) => {
      const x = val(a, sort.key), y = val(b, sort.key);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * sort.dir;
    });
  }, [data, sector, q, onlyFin, filters, sort, bySymbol, mby]);

  const setSortKey = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === "name" ? 1 : -1 }));
  const applyPreset = (p) => { setFilters(p.filters.map((f) => ({ ...f }))); setSort(p.sort); setLimit(100); };
  const saveScreen = () => {
    const name = window.prompt("Name this screen");
    if (!name) return;
    const next = [...saved.filter((s) => s.name !== name), { name, sector, onlyFin, filters, sort }];
    setSaved(next); localStorage.setItem(SAVED, JSON.stringify(next));
  };
  const openSaved = (name) => { const s = saved.find((x) => x.name === name); if (s) { setSector(s.sector); setOnlyFin(s.onlyFin); setFilters(s.filters); setSort(s.sort); } };
  const deleteSaved = (name) => { const next = saved.filter((s) => s.name !== name); setSaved(next); localStorage.setItem(SAVED, JSON.stringify(next)); };
  const exportCsv = () => {
    const head = ["Symbol", "Company", "Sector", ...cols.map((k) => mby[k]?.label || k)];
    const lines = [head, ...rows.map((r) => [r.symbol, r.name, r.sector, ...cols.map((k) => r.values[k] ?? "")])]
      .map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = `cse-screener-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const SortHead = ({ k, label, right = true, className }) => (
    <TableHead className={cn(right && "text-right", className)}>
      <Button variant="ghost" size="xs" className={cn("-mx-2 gap-1 font-medium", right && "flex-row-reverse")} onClick={() => setSortKey(k)}>
        {label}{sort.key === k ? (sort.dir > 0 ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown className="opacity-40" />}
      </Button>
    </TableHead>
  );

  if (err) return <Notice error>{err}</Notice>;
  return (<>
    <PageHeader title="Screener" description="Filter every listed company by price, liquidity, valuation, profitability and ownership. Colours rank each company within its own sector."
      actions={data && <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Columns3 />Columns</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-96 w-64 overflow-y-auto">
            {Object.entries(groups).map(([g, ms]) => (
              <div key={g}><DropdownMenuLabel className="text-xs text-muted-foreground">{g}</DropdownMenuLabel>
                {ms.filter((m) => m.key !== "price").map((m) => (
                  <DropdownMenuCheckboxItem key={m.key} checked={cols.includes(m.key)} onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(on) => setCols((c) => (on ? metrics.map((x) => x.key).filter((k) => k === m.key || c.includes(k)) : c.filter((k) => k !== m.key)))}>
                    {m.label}</DropdownMenuCheckboxItem>))}
                <DropdownMenuSeparator /></div>))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" size="sm" onClick={exportCsv}><Download />Export CSV</Button>
      </>} />
    {!data ? <LoadingCards n={3} /> : (
      <div className="grid items-start gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        <Card className="lg:sticky lg:top-18">
          <CardHeader><CardTitle>Filters</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            <InputGroup>
              <InputGroupInput placeholder="Company or symbol" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search companies" />
              {q && <InputGroupAddon align="inline-end"><Button variant="ghost" size="icon-xs" onClick={() => setQ("")} aria-label="Clear"><X /></Button></InputGroupAddon>}
            </InputGroup>
            <div className="flex flex-col gap-2">
              <Label>Sector</Label>
              <Select value={sector} onValueChange={(v) => { setSector(v); go(v === "All" ? "screener" : ["screener", v], { replace: true }); }}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="All">All sectors</SelectItem>{sectors.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="onlyfin" className="font-normal">Only companies with recent statements</Label>
              <Switch id="onlyfin" checked={onlyFin} onCheckedChange={setOnlyFin} />
            </div>
            <Separator />
            <div className="flex flex-col gap-2">
              <Eyebrow>Ready-made screens</Eyebrow>
              <div className="flex flex-wrap gap-1.5">{PRESETS.map((p) => <Button key={p.name} variant="secondary" size="xs" onClick={() => applyPreset(p)}>{p.name}</Button>)}</div>
            </div>
            <Separator />
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between"><Eyebrow>Conditions</Eyebrow>
                {filters.length > 0 && <Button variant="ghost" size="xs" onClick={() => setFilters([])}>Clear all</Button>}</div>
              {filters.map((f, i) => {
                const m = mby[f.key];
                const set = (patch) => setFilters((fs) => fs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <div key={i} className="flex flex-col gap-1.5 rounded-lg border p-2">
                    <div className="flex items-center gap-1">
                      <Select value={f.key} onValueChange={(v) => set({ key: v })}>
                        <SelectTrigger size="sm" className="min-w-0 flex-1"><SelectValue placeholder="Measure" /></SelectTrigger>
                        <SelectContent>{Object.entries(groups).map(([g, ms]) => (
                          <SelectGroup key={g}><SelectLabel>{g}</SelectLabel>{ms.filter((x) => x.key !== "price").map((x) => <SelectItem key={x.key} value={x.key}>{x.label}</SelectItem>)}</SelectGroup>))}
                        </SelectContent>
                      </Select>
                      <Button variant="ghost" size="icon-sm" onClick={() => setFilters((fs) => fs.filter((_, j) => j !== i))} aria-label="Remove condition"><X /></Button>
                    </div>
                    <div className="flex items-center gap-1">
                      <Select value={f.op} onValueChange={(v) => set({ op: v })}>
                        <SelectTrigger size="sm" className="w-20"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value=">=">≥</SelectItem><SelectItem value="<=">≤</SelectItem></SelectContent>
                      </Select>
                      <Input type="number" className="h-8" value={f.value} onChange={(e) => set({ value: e.target.value })} aria-label="Value" />
                      <span className="w-14 shrink-0 text-xs text-muted-foreground">{m?.fmt === "big" ? "Rs. M" : ["pct", "pct0", "ret"].includes(m?.fmt) ? "%" : m?.fmt === "days" ? "days" : ""}</span>
                    </div>
                  </div>
                );
              })}
              <Button variant="outline" size="sm" onClick={() => setFilters((fs) => [...fs, { key: "pe", op: "<=", value: "" }])}><Plus />Add condition</Button>
            </div>
            <Separator />
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between"><Eyebrow>Saved screens</Eyebrow>
                <Button variant="ghost" size="xs" onClick={saveScreen}><Save />Save</Button></div>
              {saved.length ? saved.map((s) => (
                <div key={s.name} className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" className="flex-1 justify-start truncate" onClick={() => openSaved(s.name)}>{s.name}</Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => deleteSaved(s.name)} aria-label={`Delete ${s.name}`}><Trash2 /></Button>
                </div>)) : <p className="text-xs text-muted-foreground">Save the current filters to reuse them. Saved in this browser.</p>}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{rows.length} {rows.length === 1 ? "company" : "companies"}</CardTitle>
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
              <span>Click any company for a quick view. Every company includes:</span>
              {ANALYSES.map((a) => <Badge key={a.tab} variant="secondary" className="gap-1 font-normal"><a.icon />{a.label}</Badge>)}
            </div>
          </CardHeader>
          <CardContent>
            {!rows.length ? <Placeholder title="No company meets these conditions." /> : <>
              <Table className="text-[13px] tabular-nums">
                <TableHeader><TableRow>
                  <SortHead k="name" label="Company" right={false} className="min-w-48" />
                  <TableHead className="text-right">Price</TableHead>
                  <SortHead k="change_pct" label="Today" />
                  {cols.map((k) => mby[k] && (
                    <SortHead key={k} k={k} label={<Tooltip><TooltipTrigger asChild><span>{mby[k].label}</span></TooltipTrigger><TooltipContent className="max-w-64">{mby[k].help}</TooltipContent></Tooltip>} />))}
                  <TableHead className="w-10"><span className="sr-only">Analyses</span></TableHead>
                </TableRow></TableHeader>
                <TableBody>{rows.slice(0, limit).map((r) => { const c = bySymbol[r.symbol]; return (
                  <TableRow key={r.symbol} className="cursor-pointer" onClick={() => setPreview(r)}>
                    <TableCell className="max-w-64"><button type="button" className="block max-w-full truncate text-left font-medium hover:underline" onClick={(e) => { e.stopPropagation(); go(["company", r.symbol]); }}>{r.name}</button>
                      <div className="truncate text-xs text-muted-foreground">{r.symbol.split(".")[0]} · {r.sector}</div></TableCell>
                    <TableCell className="text-right">{c?.price == null ? "—" : f2(c.price)}</TableCell>
                    <TableCell className={cn("text-right", tone(c?.change_pct))}>{c?.change_pct == null ? "—" : sg(c.change_pct)}</TableCell>
                    {cols.map((k) => mby[k] && <TableCell key={k} className={cn("text-right", TONE[r.ranks?.[k]?.tone])}>{show(mby[k].fmt, r.values[k])}</TableCell>)}
                    <TableCell onClick={(e) => e.stopPropagation()}><AnalysisMenu symbol={r.symbol} /></TableCell>
                  </TableRow>); })}
                </TableBody>
              </Table>
              {rows.length > limit && <div className="mt-3 flex justify-center"><Button variant="outline" size="sm" onClick={() => setLimit(rows.length)}>Show all {rows.length}</Button></div>}
              <p className="mt-3 text-xs text-muted-foreground">Rupee conditions are in millions. Green and red show each company's rank within its own sector (top and bottom third). Days to sell is for Rs. 1 million. Click a company name to open its page, or the ⋯ menu to jump to any analysis.</p>
            </>}
          </CardContent>
        </Card>
      </div>
    )}
    <CompanyQuickView row={preview} metrics={metrics} onOpenChange={(o) => !o && setPreview(null)} />
  </>);
}
