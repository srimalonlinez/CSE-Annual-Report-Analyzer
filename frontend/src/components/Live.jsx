import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { f2, sg } from "../util";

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

/* Direction of the last price change, for the flash animation. */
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
  if (!live) return err ? <div className="warn">{err}</div> : <div className="sm mut" style={{ marginBottom: 8 }}>Loading live quote…</div>;
  const m = live.market, f = live.flow, has = f.buy_pct != null;
  return (
    <div className="card live">
      <div className="row" style={{ alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <span className={"mstate " + (m.live ? "on" : "")}><i />{m.label}</span>
        <span className="sm mut">Quote time {clock(live.quote_at)} (Sri Lanka) · {ago < 120 ? `${ago}s ago` : `${Math.round(ago / 60)} min ago`}
          {m.live ? " · refreshes every few seconds" : ""}</span>
      </div>
      {live.stale && <div className="warn" style={{ marginTop: 8 }}>The CSE feed has not returned a fresh quote for over 90 seconds. Showing the last quote we have.</div>}
      {err && !live.stale && <div className="warn" style={{ marginTop: 8 }}>{err}</div>}
      <div className="k" style={{ marginTop: 12 }}>BUY / SELL PRESSURE TODAY (estimated)</div>
      {has ? <>
        <div className="pbar" role="img" aria-label={`Buy ${f.buy_pct}%, sell ${f.sell_pct}%`}>
          <i className="b" style={{ width: f.buy_pct + "%" }} /><i className="s" style={{ width: f.sell_pct + "%" }} /></div>
        <div className="row sm"><span className="up">Buy {f2(f.buy_pct)}% · {f.buy.toLocaleString()} shares</span>
          <span className="dn">Sell {f2(f.sell_pct)}% · {f.sell.toLocaleString()} shares</span></div></>
        : <div className="sm mut" style={{ marginTop: 4 }}>{m.live ? "Counting from the first trade after the server's first quote today." : "No trades were classified in the last session."}</div>}
      <details style={{ marginTop: 8 }}><summary className="sm mut" style={{ cursor: "pointer" }}>Latest trades ({live.tape.length})</summary>
        {live.tape.length ? <div className="ov"><table><thead><tr><th>Time</th><th>Price</th><th>Shares</th><th>Trades</th><th>Side</th></tr></thead>
          <tbody>{live.tape.map((t, i) => <tr key={i}><td>{clock(t.t)}</td><td>{f2(t.price)}</td><td>{t.shares.toLocaleString()}</td><td>{t.trades}</td>
            <td className={t.side === "buy" ? "up" : t.side === "sell" ? "dn" : "mut"}>{t.side === "neu" ? "—" : t.side}</td></tr>)}</tbody></table></div>
          : <div className="sm mut">No new trades seen yet.</div>}
      </details>
      <div className="sm mut" style={{ marginTop: 8 }}>Buy and sell sides are estimated from price ticks (up = buyer-initiated, down = seller-initiated). The CSE public feed does not publish the order book, so individual orders are not shown.</div>
    </div>
  );
}

export const Delta = ({ chg, chgP }) => <span className={"badge " + (chg >= 0 ? "up" : "dn")}>{chg >= 0 ? "▲ " : "▼ "}{f2(Math.abs(chg))} ({sg(chgP)})</span>;
