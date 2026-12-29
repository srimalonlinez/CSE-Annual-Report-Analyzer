import { Suspense, lazy, useEffect, useState } from "react";
import { ChartCandlestick, Search } from "lucide-react";
import { authenticate, logout, refresh } from "./api";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { go, useRoute } from "@/lib/router";
import { AppDataProvider, useAppData } from "./AppData";
import Boundary from "./components/Boundary";
import { Loading, Notice, Placeholder } from "./components/kit";
import { AppSidebar, MarketBadge, NAV } from "./components/shell/AppSidebar";
import SearchCommand from "./components/shell/SearchCommand";
import { f2, sg, tone } from "./util";

const Overview = lazy(() => import("./pages/Overview"));
const Screener = lazy(() => import("./pages/Screener"));
const Watchlist = lazy(() => import("./pages/Watchlist"));
const Portfolio = lazy(() => import("./pages/Portfolio"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Calendar = lazy(() => import("./pages/Calendar"));
const GroupsPage = lazy(() => import("./pages/GroupsPage"));
const CompanyPage = lazy(() => import("./pages/CompanyPage"));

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
              <Field><FieldLabel htmlFor="email">Email</FieldLabel>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></Field>
              <Field><FieldLabel htmlFor="pw">Password</FieldLabel>
                <Input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8}
                  autoComplete={mode === "login" ? "current-password" : "new-password"} /></Field>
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

const PAGE_LABEL = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.page, [g.group, i.label]])));

function TopBar({ route, onSearch }) {
  const { market, bySymbol } = useAppData();
  const co = route.page === "company" ? bySymbol[route.args[0]] : null;
  const crumbs = co ? [["Companies", () => go("screener")], [co.sector, () => go(["screener", co.sector])], [co.name]]
    : PAGE_LABEL[route.page] ? [[PAGE_LABEL[route.page][0]], [PAGE_LABEL[route.page][1]]] : [["Page not found"]];
  const aspi = market?.indices?.aspi;
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 h-4" />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map(([label, onClick], i) => (
            <span key={i} className="contents">
              {i > 0 && <BreadcrumbSeparator className={cn(i < crumbs.length - 1 && "hidden md:block")} />}
              <BreadcrumbItem className={cn("min-w-0", i < crumbs.length - 1 && "hidden md:inline-flex")}>
                {i === crumbs.length - 1 ? <BreadcrumbPage className="truncate">{label}</BreadcrumbPage>
                  : onClick ? <BreadcrumbLink asChild><button type="button" onClick={onClick}>{label}</button></BreadcrumbLink>
                    : <span>{label}</span>}
              </BreadcrumbItem>
            </span>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex items-center gap-3">
        {aspi && (
          <button type="button" onClick={() => go("overview")} className="hidden items-baseline gap-1.5 text-sm tabular-nums lg:flex">
            <span className="text-xs text-muted-foreground">ASPI</span><span className="font-medium">{f2(aspi.value)}</span>
            <span className={cn("text-xs", tone(aspi.change_pct))}>{sg(aspi.change_pct)}</span>
          </button>
        )}
        <span className="hidden sm:inline-flex"><MarketBadge market={market} /></span>
        <Button variant="outline" size="icon" className="md:hidden" onClick={onSearch} aria-label="Search"><Search /></Button>
      </div>
    </header>
  );
}

function Page({ route }) {
  const a = route.args;
  switch (route.page) {
    case "overview": return <Overview />;
    case "screener": return <Screener sector={a[0]} />;
    case "groups": return <GroupsPage />;
    case "calendar": return <Calendar />;
    case "watchlist": return <Watchlist />;
    case "portfolio": return <Portfolio />;
    case "alerts": return <Alerts symbol={a[0]} />;
    case "company": return <CompanyPage key={a[0]} symbol={a[0]} tab={a[1]} />;
    default: return <Placeholder title="This page does not exist.">Use the sidebar or search (Ctrl K) to find your way.</Placeholder>;
  }
}

function Shell({ user, onLogout }) {
  const route = useRoute();
  const [search, setSearch] = useState(false);
  return (
    <AppDataProvider user={user} onLogout={onLogout}>
      <SidebarProvider>
        <AppSidebar route={route} onSearch={() => setSearch(true)} />
        <SidebarInset className="min-w-0">
          <TopBar route={route} onSearch={() => setSearch(true)} />
          <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 lg:p-6">
            <Boundary label="This page" reset={route.page + "/" + route.args.join("/")}>
              <Suspense fallback={<Loading />}><Page route={route} /></Suspense>
            </Boundary>
            <p className="mt-2 text-xs text-muted-foreground">Analytics for education only. Not investment advice.</p>
          </main>
        </SidebarInset>
        <SearchCommand open={search} setOpen={setSearch} />
      </SidebarProvider>
    </AppDataProvider>
  );
}

export default function App() {
  const [user, setUser] = useState(null), [ready, setReady] = useState(false);
  useEffect(() => { refresh().then(setUser).finally(() => setReady(true)); }, []);
  if (!ready) return null;
  return user ? <Shell user={user} onLogout={async () => { await logout(); setUser(null); }} /> : <Auth onUser={setUser} />;
}
