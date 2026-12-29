/* Data every page shares: companies with latest prices, the watchlist, recently viewed companies, market headline and
   triggered alerts. Prices, the market headline and alerts refresh every minute. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";

const Ctx = createContext(null);
const RECENT = "recent-companies";

export function AppDataProvider({ user, onLogout, children }) {
  const [cos, setCos] = useState([]), [wl, setWl] = useState([]), [wlLimit, setWlLimit] = useState(null), [err, setErr] = useState("");
  const [market, setMarket] = useState(null), [alerts, setAlerts] = useState(0);
  const [recent, setRecent] = useState(() => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } });

  useEffect(() => {
    let on = true;
    const load = () => {
      api("/companies").then((r) => on && setCos(r), (e) => on && setErr(e.message));
      api("/market/overview").then((r) => on && setMarket(r), () => {});
      api("/alerts").then((r) => on && setAlerts(r.triggered), () => {});
    };
    load();
    api("/watchlist").then((r) => { if (on) { setWl(r.symbols); setWlLimit(r.limit); } }, () => {});
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    return () => { on = false; clearInterval(t); };
  }, []);

  const toggleWatch = useCallback(async (sym) => {
    const starred = wl.includes(sym);
    await api(`/watchlist/${sym}`, { method: starred ? "DELETE" : "PUT" });
    setWl((x) => (starred ? x.filter((s) => s !== sym) : [...x, sym]));
  }, [wl]);

  const addRecent = useCallback((sym) => {
    setRecent((x) => {
      const next = [sym, ...x.filter((s) => s !== sym)].slice(0, 6);
      localStorage.setItem(RECENT, JSON.stringify(next));
      return next;
    });
  }, []);

  const refreshAlerts = useCallback(() => api("/alerts").then((r) => { setAlerts(r.triggered); return r; }), []);
  const bySymbol = useMemo(() => Object.fromEntries(cos.map((c) => [c.symbol, c])), [cos]);
  const value = { user, onLogout, cos, bySymbol, wl, wlLimit, toggleWatch, recent, addRecent, market, alerts, refreshAlerts, err };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAppData = () => useContext(Ctx);
