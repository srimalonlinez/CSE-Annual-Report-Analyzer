import { Bell, ChevronRight, ExternalLink, MoreHorizontal, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ANALYSES } from "@/lib/analysis";
import { go } from "@/lib/router";
import { useAppData } from "../AppData";
import { show } from "./Compare";
import { Eyebrow, StatCard } from "./kit";
import { f2, sg, tone } from "../util";

const KEY = [["mcap", "Market value"], ["ret_1y", "1-year return"], ["vol_1y", "Volatility (1 year)"], ["exit_days", "Days to sell Rs. 1M"],
  ["pe", "P/E"], ["pb", "P/B"], ["div_yield", "Dividend yield"], ["net_margin", "Net margin"]];

/* Every analysis available for one company, as a "⋯" menu for table rows. */
export function AnalysisMenu({ symbol }) {
  const { wl, toggleWatch } = useAppData();
  const starred = wl.includes(symbol);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Analyses and actions" onClick={(e) => e.stopPropagation()}><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-xs text-muted-foreground">Analyse</DropdownMenuLabel>
        {ANALYSES.map((a) => <DropdownMenuItem key={a.tab} onSelect={() => go(["company", symbol, a.tab])}><a.icon />{a.label}</DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => toggleWatch(symbol).catch(() => {})}><Star className={cn(starred && "fill-warn text-warn")} />{starred ? "Remove from watchlist" : "Add to watchlist"}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => go(["alerts", symbol])}><Bell />Set a price alert</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* Side panel with a company's key figures and a button for every analysis. row: a screener row ({symbol, name, sector, values}). */
export default function CompanyQuickView({ row, metrics, onOpenChange }) {
  const { bySymbol, wl, toggleWatch } = useAppData();
  const c = row ? bySymbol[row.symbol] : null;
  const fmt = Object.fromEntries((metrics || []).map((m) => [m.key, m.fmt]));
  const open = (tab) => { onOpenChange(false); go(tab ? ["company", row.symbol, tab] : ["company", row.symbol]); };
  const starred = row && wl.includes(row.symbol);
  return (
    <Sheet open={!!row} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        {row && <>
          <SheetHeader className="border-b">
            <SheetTitle className="pr-6 text-lg">{row.name}</SheetTitle>
            <SheetDescription>{row.symbol.split(".")[0]} · {row.sector}</SheetDescription>
            <div className="flex items-baseline gap-2 pt-1">
              <span className="text-2xl font-semibold tabular-nums">{c?.price == null ? "—" : `Rs. ${f2(c.price)}`}</span>
              {c?.change_pct != null && <Badge variant="outline" className={cn("tabular-nums", c.change_pct >= 0 ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down")}>{sg(c.change_pct)} today</Badge>}
            </div>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => toggleWatch(row.symbol).catch(() => {})}><Star className={cn(starred && "fill-warn text-warn")} />{starred ? "On watchlist" : "Watch"}</Button>
              <Button variant="outline" size="sm" onClick={() => { onOpenChange(false); go(["alerts", row.symbol]); }}><Bell />Alert</Button>
            </div>
          </SheetHeader>
          <div className="flex flex-col gap-5 p-4">
            <div className="flex flex-col gap-2">
              <Eyebrow>Key figures</Eyebrow>
              <div className="grid grid-cols-2 gap-2">
                {KEY.map(([k, label]) => <StatCard key={k} label={label} value={show(fmt[k], row.values[k])} valueClassName="text-base" tone={k === "ret_1y" ? tone(row.values[k]) : ""} />)}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Eyebrow>Analyse this company</Eyebrow>
              {ANALYSES.map((a) => (
                <Button key={a.tab} variant="outline" className="h-auto justify-start gap-3 px-3 py-2.5 text-left whitespace-normal" onClick={() => open(a.tab)}>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted"><a.icon /></span>
                  <span className="flex min-w-0 flex-1 flex-col"><span className="font-medium">{a.label}</span><span className="text-xs font-normal text-muted-foreground">{a.desc}</span></span>
                  <ChevronRight className="text-muted-foreground" />
                </Button>
              ))}
            </div>
          </div>
          <SheetFooter className="border-t"><Button onClick={() => open()}><ExternalLink />Open company page</Button></SheetFooter>
        </>}
      </SheetContent>
    </Sheet>
  );
}
