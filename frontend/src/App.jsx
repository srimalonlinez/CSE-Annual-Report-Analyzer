import { useEffect, useMemo, useState } from "react";
import { api, authenticate, logout, refresh } from "./api";
import { Info } from "./components/Panels";
import Technicals from "./components/Technicals";
import Snapshot from "./components/Snapshot";
import Boundary from "./components/Boundary";
import { Delta, LiveStrip, useFlash, useLive } from "./components/Live";
import { big, f2, sg } from "./util";

import Forecast from "./components/Forecast";

function Auth({ onUser }) {
  const [mode, setMode] = useState("login"), [email, setEmail] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { onUser(await authenticate(mode, email, pw)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="auth card" onSubmit={submit}>
      <h1>CSE Stock Analyzer</h1>
      <p className="mut sm">{mode === "login" ? "Sign in to view company analysis." : "Create a free account. Passwords need 8+ characters."}</p>
      <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      <input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</button>{" "}
      <button type="button" className="btn ghost" onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(""); }}>
        {mode === "login" ? "Create account" : "I have an account"}</button>
    </form>
  );
}

function Dashboard({ user, onLogout }) {
  const [cos, setCos] = useState([]), [sec, setSec] = useState("All"), [q, setQ] = useState(""), [onlyWl, setOnlyWl] = useState(false);
  const [sym, setSym] = useState(""), [tab, setTab] = useState("Snapshot");
  const [d, setD] = useState(null), [err, setErr] = useState(""), [wl, setWl] = useState([]);
  useEffect(() => { api("/companies").then(setCos).catch((e) => setErr(e.message)); api("/watchlist").then((r) => setWl(r.symbols)); }, []);
  const sectors = useMemo(() => [...new Set(cos.map((c) => c.sector))].sort(), [cos]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return cos.filter((c) => (sec === "All" || c.sector === sec) && (!onlyWl || wl.includes(c.symbol))
      && (!t || c.name.toLowerCase().includes(t) || c.symbol.toLowerCase().includes(t)));
  }, [cos, sec, q, onlyWl, wl]);
  const cur = cos.find((c) => c.symbol === sym) || list[0];
  useEffect(() => {
    if (!cur) return;
    setD(null); setErr("");
    api(`/companies/${cur.symbol}/analysis`).then(setD, (e) => setErr(e.message));
  }, [cur?.symbol]);
  const { live, err: liveErr } = useLive(cur?.symbol);
  const dl = useMemo(() => (d && live && live.symbol === cur?.symbol ? { ...d, last: live.price, prev: live.prev, chg: live.change, chgP: live.change_pct,
    vol: live.volume, trades: live.trades, turn: live.turnover, dayHi: live.hi ?? d.dayHi, dayLo: live.lo ?? d.dayLo, mcap: live.mcap ?? d.mcap } : d), [d, live, cur?.symbol]);
  const flash = useFlash(dl?.last);
  const starred = cur && wl.includes(cur.symbol);
  const toggle = async () => {
    try {
      await api(`/watchlist/${cur.symbol}`, { method: starred ? "DELETE" : "PUT" });
      setWl(starred ? wl.filter((s) => s !== cur.symbol) : [...wl, cur.symbol]); setErr("");
    } catch (e) { setErr(e.message); }
  };
  const choose = (s) => { setSym(s); setTab("Snapshot"); };
  return (
    <div className="app">
      <header className="top">
        <div className="brand">CSE <b>Stock Analyzer</b></div>
        <div className="sp" />
        <div className="note">{cos.length} listed companies</div>
        <div className="note">{user.email} ({user.plan}) <button className="btn ghost" onClick={onLogout}>Sign out</button></div>
      </header>
      <div className="shell">
        <aside className="side">
          <input type="search" placeholder="Search company or symbol" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search companies" />
          <select value={sec} onChange={(e) => setSec(e.target.value)} aria-label="Sector">
            <option value="All">All sectors ({cos.length})</option>
            {sectors.map((x) => <option key={x} value={x}>{x} ({cos.filter((c) => c.sector === x).length})</option>)}
          </select>
          <div className="cnt"><span>{list.length} companies</span>
            <label><input type="checkbox" checked={onlyWl} onChange={(e) => setOnlyWl(e.target.checked)} /> Watchlist ({wl.length})</label></div>
          <ul className="clist">
            {list.map((c) => (
              <li key={c.symbol}><button className={cur?.symbol === c.symbol ? "on" : ""} onClick={() => choose(c.symbol)}>
                <span className="nm">{c.name}</span><span className="pr">{c.price == null ? "—" : f2(c.price)}</span>
                <span className="sy">{c.symbol.split(".")[0]} · {c.sector}</span>
                <span className={"ch " + ((c.change_pct || 0) >= 0 ? "up" : "dn")}>{c.change_pct == null ? "" : sg(c.change_pct)}</span></button></li>))}
            {!list.length && <li className="none sm mut">{onlyWl ? "No starred companies here yet." : `No company matches “${q}”.`}</li>}
          </ul>
        </aside>
        <main className="main">
          {!cur ? <div className="mut">Loading companies…</div> : <>
            <div className="phd">
              <div><div className="sm mut">{cur.sector} · {cur.symbol}{d?.stock_id ? ` · ID ${d.stock_id}` : ""}</div>
                <h2>{cur.name}</h2></div>
              {dl && <div className="pp"><div className="px0"><span key={dl.last} className={"px " + (flash ? "flash-" + flash : "")}>Rs. {f2(dl.last)}</span>
                <button className="star" title="Watchlist" onClick={toggle}>{starred ? "★" : "☆"}</button></div>
                <Delta chg={dl.chg} chgP={dl.chgP} />
                <div className="sm mut">Prev close {f2(dl.prev)}{dl.dayHi ? ` · Day ${f2(dl.dayLo)} – ${f2(dl.dayHi)}` : ""}</div></div>}
            </div>
            {dl && <div className="stats">
              <div><div className="k">Market cap</div><div className="v">{dl.mcap == null ? "—" : `Rs. ${big(dl.mcap)}`}</div></div>
              <div><div className="k">P/E</div><div className="v">{dl.pe == null ? "—" : f2(dl.pe)}</div></div>
              <div><div className="k">52-week range</div><div className="v">{dl.hi52 == null ? "—" : `${f2(dl.lo52)} – ${f2(dl.hi52)}`}</div></div>
              <div><div className="k">Volume</div><div className="v">{dl.vol == null ? "—" : dl.vol.toLocaleString()}</div></div>
              <div><div className="k">Est. dividend yield</div><div className="v">{dl.div == null ? "—" : f2(dl.div) + "%"}</div></div>
            </div>}
            {err && <div className="warn">{err}</div>}
            {d && <LiveStrip live={live} err={liveErr} />}
            {d && <div className="sm mut" style={{ marginBottom: 8 }}>Source: CSE public website (unofficial feed, may be delayed). Price history: {d.bars} sessions{d.history ? "" : " (Technicals and Forecasts need 200)"}.</div>}
            <div className="tabs">{["Snapshot", "Technicals", "Forecasts", "Info"].map((t) =>
              <button key={t} className={"tab" + (tab === t ? " on" : "")} onClick={() => setTab(t)}>{t}</button>)}</div>
            {!d ? <div className="mut">Loading analysis…</div> : <>
              <Boundary label={tab} reset={tab + cur.symbol}>
                {tab === "Snapshot" && <Snapshot d={dl} />}{tab === "Technicals" && <Technicals d={dl} />}
                {tab === "Forecasts" && <Forecast d={dl} />}{tab === "Info" && <Info d={dl} />}</Boundary></>}
          </>}
          <div className="sm mut" style={{ marginTop: 16 }}>Analytics for education only. Not investment advice.</div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null), [ready, setReady] = useState(false);
  useEffect(() => { refresh().then(setUser).finally(() => setReady(true)); }, []);
  if (!ready) return null;
  return user ? <Dashboard user={user} onLogout={async () => { await logout(); setUser(null); }} /> : <Auth onUser={setUser} />;
}
