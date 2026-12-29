import { useEffect, useState } from "react";
import { BellRing, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { api } from "../api";
import { useAppData } from "../AppData";
import CompanyPicker from "../components/CompanyPicker";
import { LoadingCards, Notice, PageHeader, Placeholder, Section } from "../components/kit";
import { f2, sg, tone } from "../util";

const KINDS = { above: "Price rises to or above", below: "Price falls to or below", up_pct: "Rises today by at least", down_pct: "Falls today by at least" };
const fmtTarget = (a) => (a.kind.endsWith("pct") ? `${a.target}%` : `Rs. ${f2(a.target)}`);
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export default function Alerts({ symbol }) {
  const { bySymbol, refreshAlerts } = useAppData();
  const [list, setList] = useState(undefined), [err, setErr] = useState("");
  const [f, setF] = useState({ symbol: symbol || "", kind: "above", target: "" });
  const load = () => refreshAlerts().then((r) => setList(r.alerts), (e) => setErr(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (symbol) setF((x) => ({ ...x, symbol })); }, [symbol]);
  const cur = bySymbol[f.symbol];
  const add = async (e) => {
    e.preventDefault(); setErr("");
    try { await api("/alerts", { method: "POST", body: JSON.stringify({ symbol: f.symbol, kind: f.kind, target: +f.target }) }); setF({ ...f, target: "" }); load(); }
    catch (x) { setErr(x.message); }
  };
  const act = (id, path, method) => api(`/alerts/${id}${path}`, { method }).then(load, (e) => setErr(e.message));
  return (<>
    <PageHeader title="Price alerts" description="Get flagged when a price crosses a level or moves sharply in a day." />
    <Section title="New alert">
      <form onSubmit={add} className="grid items-end gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_10rem_auto]">
        <Field><FieldLabel>Company</FieldLabel><CompanyPicker value={f.symbol} onChange={(s) => setF({ ...f, symbol: s })} className="w-full" /></Field>
        <Field><FieldLabel>Condition</FieldLabel>
          <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(KINDS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select></Field>
        <Field><FieldLabel htmlFor="tg">{f.kind.endsWith("pct") ? "Percent" : "Price (Rs.)"}</FieldLabel>
          <Input id="tg" type="number" min="0" step="any" required value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></Field>
        <Button type="submit" disabled={!f.symbol || !f.target}><Plus />Add alert</Button>
      </form>
      {cur && <p className="mt-3 text-sm text-muted-foreground">{cur.name} last traded at <span className="font-medium text-foreground tabular-nums">Rs. {f2(cur.price)}</span>
        {cur.change_pct != null && <span className={cn("ml-1 tabular-nums", tone(cur.change_pct))}>({sg(cur.change_pct)} today)</span>}.</p>}
    </Section>
    {err && <Notice error>{err}</Notice>}
    {list === undefined ? <LoadingCards n={1} /> : !list.length ? <Placeholder title="No alerts yet.">Add one above, or use the bell on a company's page.</Placeholder> : (
      <Section title="Your alerts" description={`${list.filter((a) => a.status === "triggered").length} triggered · ${list.filter((a) => a.status === "watching").length} watching`}>
        <Table className="tabular-nums">
          <TableHeader><TableRow><TableHead>Company</TableHead><TableHead>Condition</TableHead><TableHead className="text-right">Price now</TableHead>
            <TableHead className="text-right">Today</TableHead><TableHead>Status</TableHead><TableHead className="w-24" /></TableRow></TableHeader>
          <TableBody>{list.map((a) => (
            <TableRow key={a.id} className={cn(a.status === "triggered" && "bg-warn/10")}>
              <TableCell className="max-w-56"><button type="button" className="truncate text-left font-medium hover:underline" onClick={() => go(["company", a.symbol])}>{a.name}</button>
                <div className="text-xs text-muted-foreground">{a.symbol.split(".")[0]}</div></TableCell>
              <TableCell className="whitespace-normal">{KINDS[a.kind]} <span className="font-medium">{fmtTarget(a)}</span></TableCell>
              <TableCell className="text-right">{a.price == null ? "—" : f2(a.price)}</TableCell>
              <TableCell className={cn("text-right", tone(a.change_pct))}>{a.change_pct == null ? "—" : sg(a.change_pct)}</TableCell>
              <TableCell>{a.status === "triggered"
                ? <div className="flex flex-col gap-0.5"><Badge variant="outline" className="gap-1 border-warn/50 text-warn"><BellRing />Triggered</Badge>
                    <span className="text-xs text-muted-foreground">{when(a.triggered_at)}{a.triggered_price ? ` at Rs. ${f2(a.triggered_price)}` : ""}</span></div>
                : <Badge variant="secondary">{a.status === "watching" ? "Watching" : "Paused"}</Badge>}</TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  {a.status === "triggered" && <Button variant="ghost" size="icon-sm" onClick={() => act(a.id, "/reset", "POST")} aria-label="Watch again" title="Watch again"><RotateCcw /></Button>}
                  <Button variant="ghost" size="icon-sm" onClick={() => act(a.id, "", "DELETE")} aria-label="Delete alert" title="Delete"><Trash2 /></Button>
                </div>
              </TableCell>
            </TableRow>))}
          </TableBody>
        </Table>
      </Section>
    )}
    <p className="text-xs text-muted-foreground">Alerts are checked against the latest CSE quote whenever the app refreshes prices (about once a minute while it is open). Email or phone notifications are not set up yet.</p>
  </>);
}
