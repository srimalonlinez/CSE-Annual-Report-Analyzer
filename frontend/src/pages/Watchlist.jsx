import { useEffect, useMemo, useState } from "react";
import { Bell, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { api } from "../api";
import { useAppData } from "../AppData";
import CompanyPicker from "../components/CompanyPicker";
import { show } from "../components/Compare";
import { Notice, PageHeader, Placeholder, Section, StatCard } from "../components/kit";
import { f2, sg, tone } from "../util";

const COLS = [["ret_1m", "1 month", "ret"], ["ret_3m", "3 months", "ret"], ["ret_1y", "1 year", "ret"], ["turnover", "Avg turnover", "big"],
  ["pe", "P/E", "x"], ["pb", "P/B", "x"], ["div_yield", "Div. yield", "pct"]];

export default function Watchlist() {
  const { wl, wlLimit, bySymbol, toggleWatch, user } = useAppData();
  const [scr, setScr] = useState(null), [err, setErr] = useState("");
  useEffect(() => { api("/screener").then(setScr, () => {}); }, []);
  const vals = useMemo(() => Object.fromEntries((scr?.rows || []).map((r) => [r.symbol, r.values])), [scr]);
  const rows = wl.map((s) => bySymbol[s]).filter(Boolean);
  const traded = rows.filter((c) => c.change_pct != null);
  const best = traded.reduce((a, c) => (!a || c.change_pct > a.change_pct ? c : a), null);
  const worst = traded.reduce((a, c) => (!a || c.change_pct < a.change_pct ? c : a), null);
  const avg = traded.length ? traded.reduce((s, c) => s + c.change_pct, 0) / traded.length : null;
  const toggle = (s) => toggleWatch(s).then(() => setErr(""), (e) => setErr(e.message));
  const full = wlLimit != null && wl.length >= wlLimit;
  return (<>
    <PageHeader title="Watchlist" description={`${wl.length}${wlLimit ? ` of ${wlLimit}` : ""} companies on the ${user.plan} plan. Prices refresh every minute.`}
      actions={<CompanyPicker value="" onChange={toggle} exclude={wl} placeholder={full ? "Watchlist is full" : "Add a company…"} className="w-64" disabled={full} />} />
    {err && <Notice error>{err}</Notice>}
    {!rows.length ? <Placeholder title="Your watchlist is empty.">Add a company above, or star one from its page.</Placeholder> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Companies" value={rows.length} />
        <StatCard label="Average move today" value={avg == null ? "—" : sg(avg)} tone={tone(avg)} />
        <StatCard label="Best today" value={best ? sg(best.change_pct) : "—"} sub={best?.name} tone={best ? tone(best.change_pct) : ""} />
        <StatCard label="Worst today" value={worst ? sg(worst.change_pct) : "—"} sub={worst?.name} tone={worst ? tone(worst.change_pct) : ""} />
      </div>
      <Section title="Companies you follow">
        <Table className="tabular-nums">
          <TableHeader><TableRow><TableHead>Company</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">Today</TableHead>
            {COLS.map(([k, l]) => <TableHead key={k} className="text-right">{l}</TableHead>)}<TableHead className="w-20" /></TableRow></TableHeader>
          <TableBody>{rows.map((c) => { const v = vals[c.symbol] || {}; return (
            <TableRow key={c.symbol} className="cursor-pointer" onClick={() => go(["company", c.symbol])}>
              <TableCell className="max-w-64"><div className="truncate font-medium">{c.name}</div><div className="truncate text-xs text-muted-foreground">{c.symbol.split(".")[0]} · {c.sector}</div></TableCell>
              <TableCell className="text-right">{c.price == null ? "—" : f2(c.price)}</TableCell>
              <TableCell className={cn("text-right font-medium", tone(c.change_pct))}>{c.change_pct == null ? "—" : sg(c.change_pct)}</TableCell>
              {COLS.map(([k, , fmt]) => <TableCell key={k} className={cn("text-right", fmt === "ret" && tone(v[k]))}>{show(fmt, v[k])}</TableCell>)}
              <TableCell onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-end gap-1">
                  <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-sm" onClick={() => go(["alerts", c.symbol])} aria-label="Set an alert"><Bell /></Button></TooltipTrigger><TooltipContent>Set an alert</TooltipContent></Tooltip>
                  <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-sm" onClick={() => toggle(c.symbol)} aria-label="Remove from watchlist"><Star className="fill-warn text-warn" /></Button></TooltipTrigger><TooltipContent>Remove from watchlist</TooltipContent></Tooltip>
                </div>
              </TableCell>
            </TableRow>); })}
          </TableBody>
        </Table>
      </Section>
    </>}
  </>);
}
