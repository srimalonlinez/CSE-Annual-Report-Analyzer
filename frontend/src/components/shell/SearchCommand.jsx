import { useEffect } from "react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { useAppData } from "../../AppData";
import { f2, sg, tone } from "../../util";
import { NAV } from "./AppSidebar";

/* Ctrl/Cmd + K: jump to any company or page. */
export default function SearchCommand({ open, setOpen }) {
  const { cos, wl, bySymbol } = useAppData();
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [setOpen]);
  const pick = (path) => { setOpen(false); go(path); };
  const row = (c, pre = "") => (
    <CommandItem key={pre + c.symbol} value={`${pre}${c.name} ${c.symbol} ${c.sector}`} onSelect={() => pick(["company", c.symbol])}>
      <div className="flex min-w-0 flex-1 flex-col"><span className="truncate">{c.name}</span>
        <span className="truncate text-xs text-muted-foreground">{c.symbol.split(".")[0]} · {c.sector}</span></div>
      <div className="flex flex-col items-end text-xs tabular-nums"><span>{c.price == null ? "—" : f2(c.price)}</span>
        <span className={cn(tone(c.change_pct))}>{c.change_pct == null ? "" : sg(c.change_pct)}</span></div>
    </CommandItem>
  );
  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Find a company or page">
      <CommandInput placeholder="Company name, symbol or page…" />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        <CommandGroup heading="Pages">
          {NAV.flatMap((g) => g.items).map((it) => (
            <CommandItem key={it.page} value={`page ${it.label}`} onSelect={() => pick(it.page)}><it.icon />{it.label}</CommandItem>
          ))}
        </CommandGroup>
        {wl.length > 0 && <>
          <CommandSeparator />
          <CommandGroup heading="Watchlist">{wl.filter((s) => bySymbol[s]).map((s) => row(bySymbol[s], "watchlist "))}</CommandGroup>
        </>}
        <CommandSeparator />
        <CommandGroup heading="Companies">{cos.map((c) => row(c))}</CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
