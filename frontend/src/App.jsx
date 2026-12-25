import { useEffect, useMemo, useState } from "react";
import { ChartCandlestick, LogOut, Moon, Search, Star, Sun } from "lucide-react";
import { api, authenticate, logout, refresh } from "./api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import Boundary from "./components/Boundary";
import Compare from "./components/Compare";
import Forecast from "./components/Forecast";
import Info from "./components/Info";
import { Delta, LiveStrip, useFlash, useLive } from "./components/Live";
import Snapshot from "./components/Snapshot";
import Technicals from "./components/Technicals";
import { Loading, Notice, Stat } from "./components/kit";
import { applyTheme, setTheme, storedTheme } from "./theme";
import { big, f2, sg, tone } from "./util";

function Auth({ onUser }) {
  const [mode, setMode] = useState("login"), [email, setEmail] = useState(""), [pw, setPw] = useState("");
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { onUser(await authenticate(mode, email, pw)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="mb-2 flex items-center gap-2 font-semibold"><ChartCandlestick className="size-5 text-up" />CSE Stock Analyzer</div>
          <CardTitle className="text-xl">{mode === "login" ? "Sign in" : "Create an account"}</CardTitle>
          <CardDescription>{mode === "login" ? "Sign in to view company analysis." : "Create a free account. Passwords need 8+ characters."}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
              </Field>
              <Field>
                <FieldLabel htmlFor="pw">Password</FieldLabel>
                <Input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8}
                  autoComplete={mode === "login" ? "current-password" : "new-password"} />
              </Field>
              {err && <Notice error>{err}</Notice>}
              <Field>
                <Button type="submit" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</Button>
                <FieldDescription className="text-center">
                  {mode === "login" ? "No account yet? " : "Already registered? "}
                  <Button type="button" variant="link" className="h-auto p-0" onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(""); }}>
                    {mode === "login" ? "Create one" : "Sign in"}</Button>
                </FieldDescription>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ThemeButton() {
  const [dark, setDark] = useState(() => applyTheme(storedTheme()));
  const flip = () => setDark(setTheme(dark ? "light" : "dark"));
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" onClick={flip} aria-label="Switch light or dark theme">{dark ? <Sun /> : <Moon />}</Button>
      </TooltipTrigger>
      <TooltipContent>{dark ? "Light theme" : "Dark theme"}</TooltipContent>
    </Tooltip>
  );
}

function CompanyList({ list, cur, onPick, onlyWl, query }) {
  return (
    <ScrollArea className="min-h-0 flex-1 rounded-lg border">
      <div className="flex flex-col p-1">
        {list.map((c) => (
          <Button key={c.symbol} variant="ghost" onClick={() => onPick(c.symbol)}
            className={cn("grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-2.5 py-2 text-left font-normal",
              cur?.symbol === c.symbol && "bg-muted")}>
            <span className="truncate font-medium">{c.name}</span>
            <span className="text-right font-medium tabular-nums">{c.price == null ? "—" : f2(c.price)}</span>
            <span className="truncate text-xs text-muted-foreground">{c.symbol.split(".")[0]} · {c.sector}</span>
            <span className={cn("text-right text-xs tabular-nums", tone(c.change_pct))}>{c.change_pct == null ? "" : sg(c.change_pct)}</span>
          </Button>
        ))}
        {!list.length && <div className="p-3 text-sm text-muted-foreground">{onlyWl ? "No starred companies here yet." : `No company matches “${query}”.`}</div>}
      </div>
    </ScrollArea>
  );
}

const TABS = ["Snapshot", "Technicals", "Forecasts", "Compare", "Info"];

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
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur lg:px-6">
        <div className="flex items-center gap-2 font-semibold whitespace-nowrap"><ChartCandlestick className="size-5 text-up" />CSE <span className="text-up">Stock Analyzer</span></div>
        <div className="flex-1" />
        <span className="hidden text-xs text-muted-foreground md:inline">{cos.length} listed companies</span>
        <Separator orientation="vertical" className="hidden h-6 md:block" />
        <span className="hidden max-w-52 truncate text-xs text-muted-foreground sm:inline">{user.email}</span>
        <Badge variant="secondary" className="capitalize">{user.plan}</Badge>
        <ThemeButton />
        <Button variant="outline" size="sm" onClick={onLogout} aria-label="Sign out"><LogOut /><span className="hidden sm:inline">Sign out</span></Button>
      </header>

      <div className="grid flex-1 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="flex max-h-[46svh] flex-col gap-3 border-b bg-sidebar p-4 lg:sticky lg:top-14 lg:h-[calc(100svh-3.5rem)] lg:max-h-none lg:border-r lg:border-b-0">
          <InputGroup>
            <InputGroupAddon><Search /></InputGroupAddon>
            <InputGroupInput type="search" placeholder="Search company or symbol" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search companies" />
          </InputGroup>
          <Select value={sec} onValueChange={setSec}>
            <SelectTrigger className="w-full" aria-label="Sector"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All sectors ({cos.length})</SelectItem>
              {sectors.map((x) => <SelectItem key={x} value={x}>{x} ({cos.filter((c) => c.sector === x).length})</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{list.length} companies</span>
            <Toggle size="sm" variant="outline" pressed={onlyWl} onPressedChange={setOnlyWl} aria-label="Show watchlist only">
              <Star className={cn(onlyWl && "fill-current")} />Watchlist ({wl.length})</Toggle>
          </div>
          <CompanyList list={list} cur={cur} onPick={choose} onlyWl={onlyWl} query={q} />
        </aside>

        <main className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
          {!cur ? <Loading label="Loading companies…" /> : <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{cur.sector}</Badge><span>{cur.symbol}</span>{d?.stock_id ? <span>· ID {d.stock_id}</span> : null}
                </div>
                <h1 className="text-2xl font-semibold tracking-tight">{cur.name}</h1>
              </div>
              {dl && (
                <div className="flex flex-col items-end gap-1">
                  <div className="flex items-center gap-1">
                    <span key={dl.last} className={cn("animate-in fade-in-0 text-3xl font-semibold tabular-nums duration-700", flash === "up" && "text-up", flash === "dn" && "text-down")}>
                      Rs. {f2(dl.last)}</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon" onClick={toggle} aria-label={starred ? "Remove from watchlist" : "Add to watchlist"}>
                          <Star className={cn(starred && "fill-warn text-warn")} /></Button>
                      </TooltipTrigger>
                      <TooltipContent>{starred ? "Remove from watchlist" : "Add to watchlist"}</TooltipContent>
                    </Tooltip>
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
            <Tabs value={tab} onValueChange={setTab} className="gap-4">
              <TabsList className="max-w-full justify-start">
                {TABS.map((t) => <TabsTrigger key={t} value={t} className="px-4">{t}</TabsTrigger>)}
              </TabsList>
              {!d ? <Loading label="Loading analysis…" /> : TABS.map((t) => (
                <TabsContent key={t} value={t} className="flex flex-col gap-4">
                  <Boundary label={t} reset={t + cur.symbol}>
                    {t === "Snapshot" && <Snapshot d={dl} />}
                    {t === "Technicals" && <Technicals d={dl} />}
                    {t === "Forecasts" && <Forecast d={dl} />}
                    {t === "Compare" && <Compare base={cur.symbol} cos={cos} onOpen={choose} />}
                    {t === "Info" && <Info d={dl} />}
                  </Boundary>
                </TabsContent>
              ))}
            </Tabs>
          </>}
          <p className="mt-2 text-xs text-muted-foreground">Analytics for education only. Not investment advice.</p>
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
