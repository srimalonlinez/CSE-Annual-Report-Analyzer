import { useEffect, useRef, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { api } from "../api";
import { f2, sg } from "../util";
import { Details, Eyebrow, Meter, Notice } from "./kit";

const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Asia/Colombo" }) : "n/a");

/* Polls /live every ~8 s while the market is open (60 s when closed) and pauses while the tab is hidden. */
export function useLive(sym) {
  const [live, setLive] = useState(null), [err, setErr] = useState("");
  useEffect(() => {
    if (!sym) return undefined;
    setLive(null); setErr("");
    let stop = false, busy = false, timer;
    const tick = async () => {
      if (stop || busy) return;
      busy = true;
      let wait = 10000;
      if (!document.hidden) {
        try {
          const r = await api(`/companies/${sym}/live`);
          if (!stop) { setLive(r); setErr(r.error || ""); wait = r.market.live ? 8000 : 60000; }
        } catch (e) { if (!stop) { setErr(e.message); wait = 30000; } }
      }
      busy = false;
      if (!stop) timer = setTimeout(tick, wait);
    };
    const vis = () => { if (!document.hidden && !busy) { clearTimeout(timer); tick(); } };
    tick();
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", vis); };
  }, [sym]);
  return { live, err };
}

/* Direction of the last price change, for the flash. */
export function useFlash(price) {
  const prev = useRef(price), [dir, setDir] = useState("");
  useEffect(() => {
    if (price != null && prev.current != null && price !== prev.current) setDir(price > prev.current ? "up" : "dn");
    prev.current = price;
  }, [price]);
  return dir;
}

export function LiveStrip({ live, err }) {
  const [ago, setAgo] = useState(0);
  useEffect(() => {
    if (!live?.quote_at) return undefined;
    const t = () => setAgo(Math.max(0, Math.round((Date.now() - new Date(live.quote_at).getTime()) / 1000)));
    t(); const id = setInterval(t, 1000);
    return () => clearInterval(id);
  }, [live?.quote_at]);
  if (!live) return err ? <Notice error>{err}</Notice> : <p className="text-xs text-muted-foreground">Loading live quote…</p>;
  const m = live.market, f = live.flow, has = f.buy_pct != null;
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn("gap-1.5", m.live && "border-up/40 text-up")}>
            <span className={cn("size-2 rounded-full bg-muted-foreground", m.live && "animate-pulse bg-up")} />{m.label}</Badge>
          <span className="text-xs text-muted-foreground">Quote time {clock(live.quote_at)} (Sri Lanka) · {ago < 120 ? `${ago}s ago` : `${Math.round(ago / 60)} min ago`}
            {m.live ? " · refreshes every few seconds" : ""}</span>
        </div>
        {live.stale && <Notice>The CSE feed has not returned a fresh quote for over 90 seconds. Showing the last quote we have.</Notice>}
        {err && !live.stale && <Notice error>{err}</Notice>}
        <div className="flex flex-col gap-2">
          <Eyebrow>Buy / sell pressure today (estimated)</Eyebrow>
          {has ? <>
            <Meter value={f.buy_pct} tone="up" track="bg-down/70" className="h-2.5" aria-label={`Buy ${f.buy_pct}%, sell ${f.sell_pct}%`} />
            <div className="flex justify-between text-xs tabular-nums">
              <span className="text-up">Buy {f2(f.buy_pct)}% · {f.buy.toLocaleString()} shares</span>
              <span className="text-down">Sell {f2(f.sell_pct)}% · {f.sell.toLocaleString()} shares</span>
            </div>
          </> : <p className="text-xs text-muted-foreground">{m.live ? "Counting from the first trade after the server's first quote today." : "No trades were classified in the last session."}</p>}
        </div>
        <Details label={`Latest trades (${live.tape.length})`}>
          {live.tape.length ? (
            <Table>
              <TableHeader><TableRow><TableHead>Time</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">Shares</TableHead>
                <TableHead className="text-right">Trades</TableHead><TableHead className="text-right">Side</TableHead></TableRow></TableHeader>
              <TableBody>{live.tape.map((t, i) => (
                <TableRow key={i}><TableCell>{clock(t.t)}</TableCell><TableCell className="text-right tabular-nums">{f2(t.price)}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.shares.toLocaleString()}</TableCell><TableCell className="text-right tabular-nums">{t.trades}</TableCell>
                  <TableCell className={cn("text-right capitalize", t.side === "buy" ? "text-up" : t.side === "sell" ? "text-down" : "text-muted-foreground")}>{t.side === "neu" ? "—" : t.side}</TableCell></TableRow>))}
              </TableBody>
            </Table>
          ) : <p className="text-xs text-muted-foreground">No new trades seen yet.</p>}
        </Details>
        <p className="text-xs text-muted-foreground">Buy and sell sides are estimated from price ticks (up = buyer-initiated, down = seller-initiated). The CSE public feed does not publish the order book, so individual orders are not shown.</p>
      </CardContent>
    </Card>
  );
}

export const Delta = ({ chg, chgP }) => (
  <Badge variant="outline" className={cn("gap-1 tabular-nums", chg >= 0 ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down")}>
    {chg >= 0 ? <TrendingUp /> : <TrendingDown />}{f2(Math.abs(chg))} ({sg(chgP)})
  </Badge>
);
