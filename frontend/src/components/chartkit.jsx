/* Chart building blocks: shadcn/ui charts (ChartContainer + Recharts) with the app's palette. */
import { useId } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Label, LabelList, Line, Pie, PieChart,
  PolarAngleAxis, PolarRadiusAxis, RadialBar, RadialBarChart, ReferenceLine, XAxis, YAxis,
} from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { cn } from "@/lib/utils";

export const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
export const UP = "var(--up)", DOWN = "var(--down)", WARN = "var(--warn)", MUTED = "var(--muted-foreground)";

const configOf = (series) => Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: s.color || PALETTE[i % PALETTE.length] }]));

/* shadcn's ChartTooltipContent hands each row to `formatter`; this renders the usual row with a formatted value. */
export const tipFormatter = (config, fmt) => (value, name, item) => (
  <div className="flex w-full min-w-36 items-center gap-2">
    <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color || item.payload?.fill }} />
    <span className="text-muted-foreground">{config[name]?.label ?? name}</span>
    <span className="ml-auto font-mono font-medium text-foreground tabular-nums">{fmt(value, name, item)}</span>
  </div>
);

const box = (height, className) => ({ className: cn("aspect-auto w-full", className), style: { height } });

/* Bars and/or lines over periods, with an optional right-hand axis.
   series: [{ key, label, type: "bar" | "line", axis: "left" | "right", color? }] */
export function ComboChart({ data, x = "label", series, height = 240, yFmt = (v) => v, y2Fmt, legend = true, className }) {
  const config = configOf(series), right = series.some((s) => s.axis === "right");
  const fmtFor = (k) => (series.find((s) => s.key === k)?.axis === "right" ? y2Fmt || yFmt : yFmt);
  return (
    <ChartContainer config={config} {...box(height, className)}>
      <ComposedChart data={data} margin={{ top: 8, right: right ? 0 : 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={x} tickLine={false} axisLine={false} tickMargin={8} minTickGap={12} />
        <YAxis yAxisId="left" tickLine={false} axisLine={false} width={58} tickFormatter={yFmt} />
        {right && <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} width={48} tickFormatter={y2Fmt || yFmt} />}
        <ChartTooltip content={<ChartTooltipContent formatter={tipFormatter(config, (v, k) => fmtFor(k)(v))} />} />
        {legend && <ChartLegend content={<ChartLegendContent />} />}
        {series.map((s) => {
          const axis = s.axis === "right" ? "right" : "left";
          return s.type === "bar"
            ? <Bar key={s.key} dataKey={s.key} yAxisId={axis} fill={`var(--color-${s.key})`} radius={4} maxBarSize={34} />
            : <Line key={s.key} dataKey={s.key} yAxisId={axis} type="monotone" stroke={`var(--color-${s.key})`} strokeWidth={2}
                dot={data.length <= 16 ? { r: 3, fill: `var(--color-${s.key})` } : false} connectNulls />;
        })}
      </ComposedChart>
    </ChartContainer>
  );
}

/* Price area with a dashed reference line (previous close). points: [{ i, close }] */
export function PriceArea({ points, prev, height = 200, fmt }) {
  const id = useId().replace(/:/g, ""), config = { close: { label: "Close", color: PALETTE[0] } };
  const vals = points.map((p) => p.close).concat(prev != null ? [prev] : []);
  const mn = Math.min(...vals), mx = Math.max(...vals), pad = (mx - mn) * 0.1 || 1;
  return (
    <ChartContainer config={config} {...box(height)}>
      <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-close)" stopOpacity={0.35} />
            <stop offset="95%" stopColor="var(--color-close)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="i" hide />
        <YAxis domain={[mn - pad, mx + pad]} tickLine={false} axisLine={false} width={58} tickFormatter={(v) => v.toFixed(2)} />
        <ChartTooltip content={<ChartTooltipContent hideLabel formatter={tipFormatter(config, fmt)} />} />
        {prev != null && <ReferenceLine y={prev} stroke={MUTED} strokeDasharray="4 4"
          label={{ value: "Prev close", position: "insideTopLeft", fill: MUTED, fontSize: 11 }} />}
        <Area dataKey="close" type="monotone" stroke="var(--color-close)" strokeWidth={2} fill={`url(#fill-${id})`} />
      </AreaChart>
    </ChartContainer>
  );
}

/* Donut with a label in the middle. parts: [{ key, label, value, color? }] */
export function Donut({ parts, center, sub, fmt = (v) => v, height = 200 }) {
  const config = configOf(parts), data = parts.map((p) => ({ key: p.key, value: Math.max(0, p.value || 0), fill: `var(--color-${p.key})` }));
  return (
    <ChartContainer config={config} className="mx-auto aspect-square w-full" style={{ maxHeight: height }}>
      <PieChart>
        <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="key" formatter={tipFormatter(config, (v, k, item) => fmt(v, item?.payload?.key))} />} />
        <Pie data={data} dataKey="value" nameKey="key" innerRadius="62%" outerRadius="88%" strokeWidth={2} isAnimationActive={false}>
          <Label content={({ viewBox }) => (viewBox && "cx" in viewBox ? (
            <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
              {sub && <tspan x={viewBox.cx} y={viewBox.cy - 10} className="fill-muted-foreground text-[10px] tracking-wide">{sub}</tspan>}
              <tspan x={viewBox.cx} y={viewBox.cy + (sub ? 10 : 0)} className="fill-foreground text-base font-semibold">{center}</tspan>
            </text>) : null)} />
        </Pie>
      </PieChart>
    </ChartContainer>
  );
}

/* Half-circle gauge. value 0-100. */
export function Gauge({ value, color = PALETTE[0], label, sub, height = 150, className }) {
  const config = { v: { label: "Score", color } }, outer = height - 14, inner = Math.max(10, outer - 18);
  const data = [{ v: Math.max(0, Math.min(100, value ?? 0)), fill: "var(--color-v)" }];
  return (
    <ChartContainer config={config} className={cn("mx-auto aspect-auto w-full", className)} style={{ height, maxWidth: outer * 2 + 24 }}>
      <RadialBarChart data={data} startAngle={180} endAngle={0} innerRadius={inner} outerRadius={outer} cy={height - 8}>
        <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
        <RadialBar dataKey="v" background cornerRadius={8} isAnimationActive={false} />
        <PolarRadiusAxis tick={false} tickLine={false} axisLine={false}>
          <Label content={({ viewBox }) => (viewBox && "cx" in viewBox ? (
            <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle">
              <tspan x={viewBox.cx} y={viewBox.cy - (sub ? 22 : 8)} className="fill-foreground text-lg font-semibold">{label}</tspan>
              {sub && <tspan x={viewBox.cx} y={viewBox.cy - 4} className="fill-muted-foreground text-xs">{sub}</tspan>}
            </text>) : null)} />
        </PolarRadiusAxis>
      </RadialBarChart>
    </ChartContainer>
  );
}

/* Categorical bars. rows: [{ name, value }]. color(row, i) picks each bar's colour.
   vertical: true draws horizontal bars (categories down the side). */
export function Bars({ rows, fmt = (v) => v, height = 220, color, vertical, label = "Value", zero, domain, className }) {
  const config = { value: { label, color: PALETTE[0] } };
  const fill = (r, i) => (color ? color(r, i) : "var(--color-value)");
  domain = domain || (zero ? [(lo) => Math.min(0, lo), (hi) => Math.max(0, hi)] : ["auto", "auto"]);   // a zero line needs 0 on the axis
  return (
    <ChartContainer config={config} {...box(height, className)}>
      <BarChart data={rows} layout={vertical ? "vertical" : "horizontal"} margin={{ top: 18, right: vertical ? 88 : 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={!!vertical} horizontal={!vertical} />
        {vertical ? <>
          <XAxis type="number" hide domain={domain} />
          <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={118} />
        </> : <>
          <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis tickLine={false} axisLine={false} width={58} tickFormatter={fmt} domain={domain} />
        </>}
        <ChartTooltip content={<ChartTooltipContent hideIndicator formatter={tipFormatter(config, fmt)} />} />
        {zero && <ReferenceLine {...(vertical ? { x: 0 } : { y: 0 })} stroke={MUTED} />}
        <Bar dataKey="value" radius={4} maxBarSize={44} isAnimationActive={false}>
          {rows.map((r, i) => <Cell key={r.name} fill={fill(r, i)} />)}
          <LabelList dataKey="value" position={vertical ? "right" : "top"} formatter={fmt} className="fill-foreground" fontSize={11} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

/* Waterfall: steps [{ name, from, to, kind: "total" | "add" | "less" }] drawn as floating bars. */
export function Waterfall({ steps, fmt, height = 240 }) {
  const config = { size: { label: "Amount", color: PALETTE[0] } };
  const data = steps.map((s) => ({ name: s.name, base: Math.min(s.from, s.to), size: Math.abs(s.to - s.from), kind: s.kind }));
  const col = { total: PALETTE[0], add: PALETTE[1], less: PALETTE[3] };
  return (
    <ChartContainer config={config} {...box(height)}>
      <BarChart data={data} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} interval={0} fontSize={11} />
        <YAxis tickLine={false} axisLine={false} width={58} tickFormatter={fmt} />
        <ChartTooltip content={<ChartTooltipContent hideIndicator formatter={tipFormatter(config, fmt)} />} />
        <Bar dataKey="base" stackId="w" fill="transparent" tooltipType="none" isAnimationActive={false} />
        <Bar dataKey="size" stackId="w" radius={4} isAnimationActive={false}>
          {data.map((d) => <Cell key={d.name} fill={col[d.kind]} />)}
          <LabelList dataKey="size" position="top" formatter={fmt} className="fill-foreground" fontSize={11} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
