import { useEffect, useMemo, useState } from "react";
import { ExternalLink, FileText, HandCoins } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { go } from "@/lib/router";
import { api } from "../api";
import { LoadingCards, Notice, PageHeader, Placeholder, Segmented } from "../components/kit";

const dayLabel = (iso, today) => {
  const d = new Date(iso + "T00:00:00"), t = new Date(today + "T00:00:00"), diff = Math.round((d - t) / 864e5);
  const base = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return diff === 0 ? `Today · ${base}` : diff === -1 ? `Yesterday · ${base}` : diff === 1 ? `Tomorrow · ${base}` : base;
};
const isDiv = (k) => k !== "Report published";

function Event({ e }) {
  return (
    <TableRow className="cursor-pointer" onClick={() => go(["company", e.symbol])}>
      <TableCell className="w-40"><Badge variant={isDiv(e.kind) ? "default" : "outline"} className="gap-1">{isDiv(e.kind) ? <HandCoins /> : <FileText />}{e.kind}</Badge></TableCell>
      <TableCell className="max-w-64"><div className="truncate font-medium">{e.name}</div><div className="truncate text-xs text-muted-foreground">{e.symbol.split(".")[0]} · {e.sector}</div></TableCell>
      <TableCell className="whitespace-normal text-sm text-muted-foreground">{e.detail}</TableCell>
      <TableCell className="w-12 text-right" onClick={(x) => x.stopPropagation()}>
        {e.url && <Button variant="ghost" size="icon-sm" asChild><a href={e.url} target="_blank" rel="noreferrer" aria-label="Open the report PDF"><ExternalLink /></a></Button>}
      </TableCell>
    </TableRow>
  );
}

export default function Calendar() {
  const [days, setDays] = useState("30"), [kinds, setKinds] = useState(["div", "rep"]), [q, setQ] = useState("");
  const [c, setC] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => { setC(undefined); api(`/market/calendar?days=${days}`).then(setC, (e) => setErr(e.message)); }, [days]);
  const events = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (c?.events || []).filter((e) => (isDiv(e.kind) ? kinds.includes("div") : kinds.includes("rep"))
      && (!t || e.name.toLowerCase().includes(t) || e.symbol.toLowerCase().includes(t)));
  }, [c, kinds, q]);
  const upcoming = events.filter((e) => e.date > c?.today).sort((a, b) => a.date.localeCompare(b.date));
  const past = events.filter((e) => e.date <= c?.today);
  const byDay = past.reduce((m, e) => ((m[e.date] ||= []).push(e), m), {});
  return (<>
    <PageHeader title="Calendar" description="Dividend dates from CSE announcements and financial reports as they are published."
      actions={<Segmented value={days} onChange={setDays} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"]]} label="Period" />} />
    <div className="flex flex-wrap items-center gap-3">
      <ToggleGroup type="multiple" variant="outline" size="sm" value={kinds} onValueChange={(v) => v.length && setKinds(v)}>
        <ToggleGroupItem value="div" className="px-3"><HandCoins />Dividends</ToggleGroupItem>
        <ToggleGroupItem value="rep" className="px-3"><FileText />Reports</ToggleGroupItem>
      </ToggleGroup>
      <InputGroup className="w-64"><InputGroupInput placeholder="Filter by company" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter by company" /></InputGroup>
      {c && <span className="text-xs text-muted-foreground">{events.length} events</span>}
    </div>
    {err && <Notice error>{err}</Notice>}
    {c === undefined ? <LoadingCards n={2} /> : <>
      {upcoming.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Coming up</CardTitle></CardHeader>
          <CardContent><Table><TableBody>{upcoming.map((e, i) => (
            <TableRow key={i} className="cursor-pointer" onClick={() => go(["company", e.symbol])}>
              <TableCell className="w-44 text-sm font-medium">{dayLabel(e.date, c.today)}</TableCell>
              <TableCell className="w-40"><Badge className="gap-1"><HandCoins />{e.kind}</Badge></TableCell>
              <TableCell className="font-medium">{e.name}</TableCell><TableCell className="text-sm text-muted-foreground">{e.detail}</TableCell>
            </TableRow>))}</TableBody></Table></CardContent>
        </Card>
      )}
      {!past.length && !upcoming.length ? <Placeholder title="Nothing in this period." /> : Object.entries(byDay).map(([d, list]) => (
        <Card key={d} size="sm">
          <CardHeader><CardTitle className="flex items-center gap-2">{dayLabel(d, c.today)}<Badge variant="secondary">{list.length}</Badge></CardTitle></CardHeader>
          <CardContent><Table><TableBody>{list.map((e, i) => <Event key={i} e={e} />)}</TableBody></Table></CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">Dividend dates come from the CSE announcements the platform has recorded since it started running; reports are the financial statements companies upload to the CSE.</p>
    </>}
  </>);
}
