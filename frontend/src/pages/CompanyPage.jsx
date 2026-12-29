import { useEffect, useMemo, useState } from "react";
import { Bell, Star } from "lucide-react";
import { api } from "../api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { useAppData } from "../AppData";
import Boundary from "../components/Boundary";
import Compare from "../components/Compare";
import Forecast from "../components/Forecast";
import Info from "../components/Info";
import { Delta, LiveStrip, useFlash, useLive } from "../components/Live";
import Ownership from "../components/Ownership";
import Snapshot from "../components/Snapshot";
import Technicals from "../components/Technicals";
import { Loading, Notice, Placeholder, Stat } from "../components/kit";
import { big, f2 } from "../util";
import { ANALYSES } from "@/lib/analysis";

/* Page tabs; "financials" is the Snapshot tab opened on its Financials view. */
const TABS = ANALYSES.filter((a) => a.tab !== "financials").map((a) => [a.tab, { compare: "Compare", ownership: "Ownership", info: "Info" }[a.tab] || a.label, a.icon]);

export default function CompanyPage({ symbol, tab = "snapshot" }) {
  const { bySymbol, cos, wl, toggleWatch, addRecent } = useAppData();
  const cur = bySymbol[symbol];
  const [d, setD] = useState(null), [err, setErr] = useState("");
  useEffect(() => {
    if (!cur) return;
    setD(null); setErr(""); addRecent(symbol);
    api(`/companies/${symbol}/analysis`).then(setD, (e) => setErr(e.message));
  }, [symbol, !!cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const { live, err: liveErr } = useLive(cur ? symbol : null);
  const dl = useMemo(() => (d && live && live.symbol === symbol ? { ...d, last: live.price, prev: live.prev, chg: live.change, chgP: live.change_pct,
    vol: live.volume, trades: live.trades, turn: live.turnover, dayHi: live.hi ?? d.dayHi, dayLo: live.lo ?? d.dayLo, mcap: live.mcap ?? d.mcap } : d), [d, live, symbol]);
  const flash = useFlash(dl?.last);
  if (!cos.length) return <Loading label="Loading companies…" />;
  if (!cur) return <Placeholder title={`No listed company with the symbol ${symbol}.`}>Use the search (Ctrl K) to find a company.</Placeholder>;
  const starred = wl.includes(symbol);
  const star = () => toggleWatch(symbol).then(() => setErr(""), (e) => setErr(e.message));
  const open = (s) => go(["company", s]);
  const sub = tab === "financials" ? "financials" : "snapshot";
  const valid = TABS.some(([k]) => k === tab) ? tab : "snapshot";
  return (<>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className="cursor-pointer" onClick={() => go(["screener", cur.sector])}>{cur.sector}</Badge>
          <span>{symbol}</span>{d?.stock_id ? <span>· ID {d.stock_id}</span> : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{cur.name}</h1>
      </div>
      {dl && (
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <span key={dl.last} className={cn("animate-in fade-in-0 text-3xl font-semibold tabular-nums duration-700", flash === "up" && "text-up", flash === "dn" && "text-down")}>Rs. {f2(dl.last)}</span>
            <Tooltip><TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={star} aria-label={starred ? "Remove from watchlist" : "Add to watchlist"}><Star className={cn(starred && "fill-warn text-warn")} /></Button>
            </TooltipTrigger><TooltipContent>{starred ? "Remove from watchlist" : "Add to watchlist"}</TooltipContent></Tooltip>
            <Tooltip><TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={() => go(["alerts", symbol])} aria-label="Set a price alert"><Bell /></Button>
            </TooltipTrigger><TooltipContent>Set a price alert</TooltipContent></Tooltip>
          </div>
          <Delta chg={dl.chg} chgP={dl.chgP} />
          <span className="text-xs text-muted-foreground tabular-nums">Prev close {f2(dl.prev)}{dl.dayHi ? ` · Day ${f2(dl.dayLo)} – ${f2(dl.dayHi)}` : ""}</span>
        </div>
      )}
    </div>
    {dl && (
      <Card size="sm">
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
          <Stat label="Market cap" value={dl.mcap == null ? "—" : `Rs. ${big(dl.mcap)}`} />
          <Stat label="P/E" value={dl.pe == null ? "—" : f2(dl.pe)} />
          <Stat label="52-week range" value={dl.hi52 == null ? "—" : `${f2(dl.lo52)} – ${f2(dl.hi52)}`} />
          <Stat label="Volume" value={dl.vol == null ? "—" : dl.vol.toLocaleString()} />
          <Stat label="Est. dividend yield" value={dl.div == null ? "—" : f2(dl.div) + "%"} />
        </CardContent>
      </Card>
    )}
    {err && <Notice error>{err}</Notice>}
    {d && <LiveStrip live={live} err={liveErr} />}
    {d && <p className="text-xs text-muted-foreground">Source: CSE public website (unofficial feed, may be delayed). Price history: {d.bars} sessions{d.history ? "" : " (Technicals and Forecasts need 200)"}.</p>}
    <Tabs value={valid} onValueChange={(t) => go(["company", symbol, t], { replace: true })} className="gap-4">
      <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden">
        {TABS.map(([k, label, Icon]) => <TabsTrigger key={k} value={k} className="px-3"><Icon />{label}</TabsTrigger>)}
      </TabsList>
      {!d ? <Loading label="Loading analysis…" /> : TABS.map(([k, label]) => (
        <TabsContent key={k} value={k} className="flex flex-col gap-4">
          <Boundary label={label} reset={k + symbol}>
            {k === "snapshot" && <Snapshot key={sub} d={dl} sub={sub} />}
            {k === "technicals" && <Technicals d={dl} />}
            {k === "forecasts" && <Forecast d={dl} />}
            {k === "compare" && <Compare base={symbol} cos={cos} onOpen={open} />}
            {k === "ownership" && <Ownership symbol={symbol} onOpen={open} />}
            {k === "info" && <Info d={dl} />}
          </Boundary>
        </TabsContent>
      ))}
    </Tabs>
  </>);
}
