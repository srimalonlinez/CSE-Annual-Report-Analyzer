import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { api } from "../api";
import CompanyPicker from "../components/CompanyPicker";
import { Donut, PALETTE } from "../components/chartkit";
import { LoadingCards, Meter, Notice, PageHeader, Placeholder, Section, StatCard } from "../components/kit";
import { big, f2, sg, tone } from "../util";

const EMPTY = { id: null, symbol: "", shares: "", avg_cost: "", note: "" };
const rs = (v) => (v == null ? "—" : `Rs. ${big(v)}`);
const signed = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}Rs. ${big(Math.abs(v))}`);

function HoldingDialog({ open, setOpen, initial, onSaved }) {
  const [f, setF] = useState(EMPTY), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF(initial || EMPTY); setErr(""); } }, [open, initial]);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const body = JSON.stringify({ symbol: f.symbol, shares: +f.shares, avg_cost: +f.avg_cost, note: f.note });
      await api(f.id ? `/portfolio/${f.id}` : "/portfolio", { method: f.id ? "PUT" : "POST", body });
      setOpen(false); onSaved();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={save}>
          <DialogHeader><DialogTitle>{f.id ? "Edit holding" : "Add a holding"}</DialogTitle>
            <DialogDescription>Saved to your account. Valued at the latest CSE price.</DialogDescription></DialogHeader>
          <FieldGroup className="py-4">
            <Field><FieldLabel>Company</FieldLabel><CompanyPicker value={f.symbol} onChange={(s) => setF({ ...f, symbol: s })} className="w-full" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field><FieldLabel htmlFor="sh">Shares</FieldLabel><Input id="sh" type="number" min="0" step="any" required value={f.shares} onChange={(e) => setF({ ...f, shares: e.target.value })} /></Field>
              <Field><FieldLabel htmlFor="ac">Average cost (Rs.)</FieldLabel><Input id="ac" type="number" min="0" step="any" required value={f.avg_cost} onChange={(e) => setF({ ...f, avg_cost: e.target.value })} /></Field>
            </div>
            <FieldDescription>Use the cost per share including brokerage and other fees, so gains are after costs.</FieldDescription>
            <Field><FieldLabel htmlFor="nt">Note (optional)</FieldLabel><Input id="nt" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            {err && <Notice error>{err}</Notice>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !f.symbol}>{f.id ? "Save changes" : "Add holding"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Portfolio() {
  const [p, setP] = useState(undefined), [err, setErr] = useState(""), [dlg, setDlg] = useState(false), [edit, setEdit] = useState(null), [confirm, setConfirm] = useState(null);
  const load = () => api("/portfolio").then(setP, (e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const remove = async (id) => { await api(`/portfolio/${id}`, { method: "DELETE" }).catch((e) => setErr(e.message)); setConfirm(null); load(); };
  const openAdd = () => { setEdit(null); setDlg(true); };
  if (err && !p) return <Notice error>{err}</Notice>;
  const t = p?.totals, hs = p?.holdings || [];
  const top = hs.filter((h) => h.value).slice(0, 7), rest = hs.filter((h) => h.value).slice(7).reduce((s, h) => s + h.value, 0);
  const parts = [...top.map((h, i) => ({ key: `h${i}`, label: h.symbol.split(".")[0], value: h.value, color: PALETTE[i % PALETTE.length] })),
    ...(rest ? [{ key: "rest", label: "Others", value: rest, color: "var(--muted-foreground)" }] : [])];
  return (<>
    <PageHeader title="Portfolio" description="Your holdings valued at the latest CSE prices. Stored in your account." actions={<Button size="sm" onClick={openAdd}><Plus />Add holding</Button>} />
    <HoldingDialog open={dlg} setOpen={setDlg} initial={edit} onSaved={load} />
    {err && <Notice error>{err}</Notice>}
    {p === undefined ? <LoadingCards n={3} /> : !hs.length ? <Placeholder title="No holdings yet.">Add the shares you own to track their value, gains and allocation.</Placeholder> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Market value" value={rs(t.value)} sub={`${t.priced} of ${hs.length} holdings priced`} />
        <StatCard label="Cost" value={rs(t.cost)} />
        <StatCard label="Total gain" value={signed(t.gain)} sub={t.gain_pct == null ? "" : sg(t.gain_pct)} tone={tone(t.gain)} />
        <StatCard label="Today" value={signed(t.day)} sub={t.value ? sg((t.day / (t.value - t.day)) * 100) : ""} tone={tone(t.day)} />
      </div>
      <Section title="Holdings">
          <Table className="tabular-nums">
            <TableHeader><TableRow><TableHead>Company</TableHead><TableHead className="text-right">Shares</TableHead><TableHead className="text-right">Avg cost</TableHead>
              <TableHead className="text-right">Price</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">Gain</TableHead>
              <TableHead className="text-right">Today</TableHead><TableHead className="w-28">Weight</TableHead><TableHead className="w-20" /></TableRow></TableHeader>
            <TableBody>{hs.map((h) => (
              <TableRow key={h.id}>
                <TableCell className="max-w-56"><button type="button" className="truncate text-left font-medium hover:underline" onClick={() => go(["company", h.symbol])}>{h.name}</button>
                  <div className="truncate text-xs text-muted-foreground">{h.symbol.split(".")[0]}{h.note ? ` · ${h.note}` : ""}</div></TableCell>
                <TableCell className="text-right">{h.shares.toLocaleString()}</TableCell>
                <TableCell className="text-right">{f2(h.avg_cost)}</TableCell>
                <TableCell className="text-right">{h.price == null ? "—" : f2(h.price)}</TableCell>
                <TableCell className="text-right">{rs(h.value)}</TableCell>
                <TableCell className={cn("text-right", tone(h.gain))}>{signed(h.gain)}<div className="text-xs">{h.gain_pct == null ? "" : sg(h.gain_pct)}</div></TableCell>
                <TableCell className={cn("text-right", tone(h.day))}>{h.day_pct == null ? "—" : sg(h.day_pct)}</TableCell>
                <TableCell>{h.weight == null ? "—" : <div className="flex flex-col gap-1"><span className="text-xs">{h.weight.toFixed(1)}%</span><Meter value={h.weight} tone="chart1" className="h-1.5" /></div>}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon-sm" onClick={() => { setEdit({ id: h.id, symbol: h.symbol, shares: h.shares, avg_cost: h.avg_cost, note: h.note }); setDlg(true); }} aria-label="Edit"><Pencil /></Button>
                    {confirm === h.id
                      ? <Button variant="destructive" size="xs" onClick={() => remove(h.id)}>Delete</Button>
                      : <Button variant="ghost" size="icon-sm" onClick={() => setConfirm(h.id)} aria-label="Delete"><Trash2 /></Button>}
                  </div>
                </TableCell>
              </TableRow>))}
            </TableBody>
          </Table>
        </Section>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Allocation" description="By market value">
            <Donut parts={parts} center={rs(t.value)} sub="PORTFOLIO" fmt={(v) => rs(v)} height={200} />
            <div className="mt-2 flex flex-col gap-1.5 text-sm">{parts.map((x) => (
              <div key={x.key} className="flex items-center justify-between"><span className="flex items-center gap-2"><span className="size-2.5 rounded-[2px]" style={{ background: x.color }} />{x.label}</span>
                <span className="tabular-nums">{((x.value / t.value) * 100).toFixed(1)}%</span></div>))}</div>
          </Section>
          <Section title="By sector">
            {p.sectors.map((s) => (
              <div key={s.sector} className="flex flex-col gap-1 border-b py-2 last:border-b-0">
                <div className="flex justify-between text-sm"><span>{s.sector}</span><span className="tabular-nums">{((s.value / t.value) * 100).toFixed(1)}%</span></div>
                <Meter value={s.value} max={t.value} tone="chart3" className="h-1.5" />
              </div>))}
          </Section>
        </div>
      <p className="text-xs text-muted-foreground">Gains use the average cost you entered. Dividends received and bonus issues or splits are not adjusted automatically; edit the shares and cost after a corporate action.</p>
    </>}
  </>);
}
