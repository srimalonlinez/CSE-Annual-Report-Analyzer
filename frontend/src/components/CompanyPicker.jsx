import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useAppData } from "../AppData";

/* Searchable company combobox. value: symbol or "". exclude: symbols not offered. */
export default function CompanyPicker({ value, onChange, exclude = [], placeholder = "Choose a company", className, disabled }) {
  const { cos, bySymbol } = useAppData();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className={cn("justify-between font-normal", className)}>
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value ? bySymbol[value]?.name || value : placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search company or symbol…" />
          <CommandList>
            <CommandEmpty>No company found.</CommandEmpty>
            <CommandGroup>
              {cos.filter((c) => !exclude.includes(c.symbol)).map((c) => (
                <CommandItem key={c.symbol} value={`${c.name} ${c.symbol}`} onSelect={() => { onChange(c.symbol); setOpen(false); }}>
                  <Check className={cn(value === c.symbol ? "opacity-100" : "opacity-0")} />
                  <div className="flex min-w-0 flex-col"><span className="truncate">{c.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{c.symbol.split(".")[0]} · {c.sector}</span></div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
