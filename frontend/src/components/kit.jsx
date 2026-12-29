/* Small building blocks shared by every tab, made only from shadcn/ui components. */
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { ChevronDown, CircleAlert, Info } from "lucide-react";

/* Card with an optional title, description and action (top right). */
export function Section({ title, description, action, className, contentClassName, size, children }) {
  return (
    <Card className={className} size={size}>
      {(title || description || action) && (
        <CardHeader>
          {title && <CardTitle>{title}</CardTitle>}
          {description && <CardDescription>{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}

/* Single-choice segmented control. options: ["A", "B"] or [["value", "Label"], ...] */
export function Segmented({ value, onChange, options, size = "sm", className, label }) {
  return (
    <ToggleGroup type="single" variant="outline" size={size} value={value} aria-label={label}
      onValueChange={(v) => v && onChange(v)} className={className}>
      {options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return <ToggleGroupItem key={v} value={v} className="px-3">{l}</ToggleGroupItem>;
      })}
    </ToggleGroup>
  );
}

/* Label over a value, with an optional line underneath. */
export const Stat = ({ label, value, sub, tone, className, valueClassName }) => (
  <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className={cn("truncate text-lg font-semibold tabular-nums", tone, valueClassName)}>{value}</span>
    {sub != null && sub !== "" && <span className={cn("text-xs", tone || "text-muted-foreground")}>{sub}</span>}
  </div>
);

/* A Stat inside its own small card. */
export const StatCard = ({ className, ...p }) => (
  <Card size="sm" className={cn("bg-muted/40", className)}><CardContent><Stat {...p} /></CardContent></Card>
);

/* One label / value row; rows stack with dividers. */
export const KV = ({ k, v, tone }) => (
  <div className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-b-0">
    <span className="text-muted-foreground">{k}</span>
    <span className={cn("text-right font-medium tabular-nums", tone)}>{v}</span>
  </div>
);

export function Notice({ title, children, error, className }) {
  return (
    <Alert variant={error ? "destructive" : "default"} className={className}>
      {error ? <CircleAlert /> : <Info />}
      {title && <AlertTitle>{title}</AlertTitle>}
      {children && <AlertDescription>{children}</AlertDescription>}
    </Alert>
  );
}

export const Loading = ({ label = "Loading…", className }) => (
  <div className={cn("flex items-center gap-2 py-6 text-sm text-muted-foreground", className)}><Spinner />{label}</div>
);

/* Skeleton grid while a tab loads. */
export const LoadingCards = ({ n = 3 }) => (
  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-44 rounded-xl" />)}
  </div>
);

/* Empty state for a card whose data is not available yet. */
export const Placeholder = ({ title, children, className }) => (
  <Empty className={cn("border border-dashed p-6", className)}>
    <EmptyHeader>
      <EmptyTitle className="text-sm">{title}</EmptyTitle>
      {children && <EmptyDescription>{children}</EmptyDescription>}
    </EmptyHeader>
  </Empty>
);

const BAR = {
  primary: "", up: "[&>[data-slot=progress-indicator]]:bg-up", down: "[&>[data-slot=progress-indicator]]:bg-down",
  warn: "[&>[data-slot=progress-indicator]]:bg-warn", chart1: "[&>[data-slot=progress-indicator]]:bg-chart-1",
  chart3: "[&>[data-slot=progress-indicator]]:bg-chart-3", chart5: "[&>[data-slot=progress-indicator]]:bg-chart-5",
};
/* Progress bar used as a meter: value out of max, coloured by tone (primary | up | down | warn | chart1). */
export function Meter({ value, max = 100, tone = "primary", className, track, ...props }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return <Progress value={pct} className={cn("h-2", BAR[tone], track, className)} {...props} />;
}

/* Position of a value inside a low-high range. */
export function RangeMeter({ label, lo, hi, v, fmt }) {
  if (lo == null || hi == null || v == null) return null;
  const p = Math.max(0, Math.min(100, ((v - lo) / ((hi - lo) || 1)) * 100));
  return (
    <div className="flex flex-col gap-2 border-b py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="tabular-nums">{fmt(v)} <span className="text-xs text-muted-foreground">· {p.toFixed(0)}% of range</span></span>
      </div>
      <Meter value={p} tone="chart1" />
      <div className="flex justify-between text-xs text-muted-foreground tabular-nums"><span>{fmt(lo)}</span><span>{fmt(hi)}</span></div>
    </div>
  );
}

/* Simple data table: head = column labels, rows = arrays of cells. First column left-aligned, the rest right. */
export function DataTable({ head, rows, className, firstHead = "" }) {
  return (
    <Table className={className}>
      <TableHeader>
        <TableRow>
          <TableHead>{firstHead}</TableHead>
          {head.map((h) => <TableHead key={h} className="text-right">{h}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([k, vals]) => (
          <TableRow key={k}>
            <TableCell className="font-medium">{k}</TableCell>
            {vals.map((v, i) => <TableCell key={i} className="text-right tabular-nums">{v}</TableCell>)}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/* "Show details" disclosure. */
export function Details({ label, children, className }) {
  return (
    <Collapsible className={cn("group/details", className)}>
      <CollapsibleTrigger className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronDown className="size-4 transition-transform group-data-[state=open]/details:rotate-180" />{label}
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

/* Title row at the top of a page. */
export const PageHeader = ({ title, description, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div className="flex min-w-0 flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

/* Small uppercase heading inside a card. */
export const Eyebrow = ({ children, className }) => (
  <div className={cn("text-xs font-medium tracking-wide text-muted-foreground uppercase", className)}>{children}</div>
);
