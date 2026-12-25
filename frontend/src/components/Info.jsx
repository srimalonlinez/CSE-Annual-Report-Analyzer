import { useEffect, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "../api";
import { big, f2, nx } from "../util";
import { Loading, Meter, Placeholder, Section, Stat } from "./kit";

const initials = (n) => n.replace(/\([^)]*\)/g, " ").replace(/^(mr|mrs|ms|dr|prof|eng|rtd|hon)\.?\s+/i, "").split(/[\s.]+/).filter(Boolean)
  .slice(0, 2).map((w) => w[0].toUpperCase()).join("");
/* The CSE feed often puts the designation inside the name: "K. (Non-Executive Independent Director) De Silva". */
function director(d) {
  const m = d.name.match(/\(([^)]*director[^)]*)\)/i);
  const name = m ? d.name.replace(m[0], " ").replace(/\s+/g, " ").trim() : d.name;
  return { name, type: d.type || (m ? m[1].replace(/\s*director\s*/i, "").trim() : "") };
}
const typeVariant = (t) => (/independent/i.test(t) && !/non[\s-]*independent/i.test(t) ? "secondary" : /^executive/i.test(t) ? "default" : "outline");

export function GovernanceView({ g }) {
  const mx = Math.max(...g.holders.map((h) => h.pct ?? 0), 0.0001);
  return (<>
    <Section title="Board of directors" description={`${g.directors.length} members, from the CSE company profile`}>
      {g.directors.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {g.directors.map((raw) => {
            const d = director(raw);
            return (
              <Card key={raw.name} size="sm" className="bg-muted/40">
                <CardContent className="flex items-start gap-3">
                  <Avatar><AvatarFallback>{initials(d.name) || "?"}</AvatarFallback></Avatar>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium break-words">{d.name}</span>
                    <span className="text-xs text-muted-foreground">{raw.role}</span>
                    {d.type && <Badge variant={typeVariant(d.type)} className="whitespace-normal">{d.type}</Badge>}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : <Placeholder title="No directors loaded for this company." />}
    </Section>
    <Section title="Top 10 shareholders" action={g.top_pct != null && <Badge variant="secondary">Top 10 hold {f2(g.top_pct)}%</Badge>}
      description={`Source: ${g.source === "annual_report" ? "company annual report" : g.source}${g.as_of ? `, as at ${g.as_of}` : ""}. Holdings can change after this date.`}>
      {g.holders.length ? (
        <Table>
          <TableHeader><TableRow><TableHead className="w-10">#</TableHead><TableHead>Shareholder</TableHead>
            <TableHead className="text-right">Shares</TableHead><TableHead className="w-48">Holding</TableHead></TableRow></TableHeader>
          <TableBody>{g.holders.map((h) => (
            <TableRow key={h.rank}>
              <TableCell className="text-muted-foreground">{h.rank}</TableCell>
              <TableCell className="whitespace-normal">{h.name}</TableCell>
              <TableCell className="text-right tabular-nums">{Math.round(h.shares).toLocaleString()}</TableCell>
              <TableCell>{h.pct == null ? "—" : (
                <div className="flex flex-col gap-1"><span className="font-medium tabular-nums">{f2(h.pct)}%</span><Meter value={h.pct} max={mx} tone="chart1" className="h-1.5" /></div>)}</TableCell>
            </TableRow>))}
          </TableBody>
        </Table>
      ) : <Placeholder title="No shareholders loaded for this company." />}
    </Section>
  </>);
}

function Governance({ sym }) {
  const [g, setG] = useState(undefined);
  useEffect(() => {
    let on = true; setG(undefined);
    api(`/companies/${sym}/governance`).then((r) => on && setG(r), () => on && setG({ available: false }));
    return () => { on = false; };
  }, [sym]);
  if (g === undefined) return <Loading label="Loading board and shareholders…" />;
  if (!g.available) return (
    <Section title="Board of directors & top 10 shareholders">
      <Placeholder title="Not available for this company yet.">The board comes from the CSE company profile and the shareholders from the
        "twenty largest shareholders" table in the company's published reports. The server reads both automatically; a company appears here
        once its report has been processed.</Placeholder>
    </Section>
  );
  return <GovernanceView g={g} />;
}

export default function Info({ d }) {
  return (<>
    <Section title="Corporate information" description="From the CSE company profile">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        <Stat label="Company" value={d.name} valueClassName="text-base" />
        <Stat label="Symbol" value={d.sym} valueClassName="text-base" />
        <Stat label="Sector" value={d.sec} valueClassName="text-base" />
        <Stat label="ISIN" value={d.isin || "—"} valueClassName="text-base" />
        <Stat label="Issue date" value={d.issue_date || "—"} valueClassName="text-base" />
        <Stat label="Par value" value={d.par_value == null ? "—" : `Rs. ${f2(d.par_value)}`} valueClassName="text-base" />
        <Stat label="Shares issued" value={d.sh == null ? "—" : big(d.sh * 1e6)} valueClassName="text-base" />
        <Stat label="ASI beta" value={nx(d.beta_aspi)} valueClassName="text-base" />
      </div>
    </Section>
    <Governance sym={d.sym} />
  </>);
}
