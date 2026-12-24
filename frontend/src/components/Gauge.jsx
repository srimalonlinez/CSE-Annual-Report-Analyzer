import { useCallback, useRef, useState } from "react";
import ApexChart from "react-apexcharts";

const Chart = ApexChart?.default ?? ApexChart; // CJS/ESM interop safe
// Semi-circle gauge: ApexCharts radialBar (-90..90 deg) painted with a red -> green gradient. The chart is drawn at a
// fixed reference size, measured once, then scaled/positioned with CSS so it fits any `size`; the needle is plain SVG
// on top. score in [-1, 1].
const STOPS = [[0, "#ef4444"], [35, "#f59e0b"], [65, "#a3e635"], [100, "#4ade80"]];
const REF = 300, THICK = 0.17; // reference chart size, arc thickness as a fraction of its outer radius

const OPTIONS = {
  chart: { type: "radialBar", sparkline: { enabled: true }, animations: { enabled: false } },
  plotOptions: { radialBar: { startAngle: -90, endAngle: 90, hollow: { size: "70%" }, track: { background: "transparent", strokeWidth: "100%" }, dataLabels: { show: false } } },
  fill: { type: "gradient", colors: [STOPS[0][1]], gradient: { type: "horizontal", shade: "dark", gradientToColors: [STOPS[3][1]], inverseColors: false, opacityFrom: 1, opacityTo: 1, colorStops: STOPS.map(([offset, col]) => ({ offset, color: col, opacity: 1 })) } },
  stroke: { lineCap: "round" }, tooltip: { enabled: false }, states: { hover: { filter: { type: "none" } }, active: { filter: { type: "none" } } },
};

export default function Gauge({ score, color, size = 250 }) {
  const box = useRef(null), [raw, setRaw] = useState(null);
  const measure = useCallback(() => {
    const el = box.current, arc = el?.querySelector(".apexcharts-radialbar-area");
    if (!arc) return;
    const a = arc.getBoundingClientRect(), b = el.getBoundingClientRect();
    setRaw((r) => r || (a.width ? { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height } : null)); // first (unscaled) measurement only
  }, []);
  const opts = { ...OPTIONS, chart: { ...OPTIONS.chart, events: { mounted: measure, updated: measure } } };
  const Wa = size * 0.8, s = raw ? Wa / raw.w : 1, th = raw ? raw.w * THICK / 2 * s : size * 0.06;
  const cx = size / 2, cy = Wa / 2 + th / 2 + 2, H = Math.round(cy + th / 2 + 4);
  const ang = (Math.max(-1, Math.min(1, score)) * 90 * Math.PI) / 180, L = (Wa / 2 - th / 2) * 0.86;
  const tx = raw ? cx - (raw.x + raw.w / 2) * s : 0, ty = raw ? cy - (raw.y + raw.h) * s : 0;
  return (
    <div style={{ position: "relative", width: size, height: H, maxWidth: "100%", margin: "0 auto", overflow: "hidden" }} role="img" aria-label="Rating gauge">
      <div ref={box} style={{ position: "absolute", left: 0, top: 0, width: REF, height: REF, transformOrigin: "0 0", transform: `translate(${tx}px,${ty}px) scale(${s})`, opacity: raw ? 1 : 0 }}>
        <Chart type="radialBar" options={opts} series={[100]} width={REF} height={REF} />
      </div>
      {raw && <svg width={size} height={H} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        <line x1={cx} y1={cy} x2={cx + L * Math.sin(ang)} y2={cy - L * Math.cos(ang)} stroke={color} strokeWidth="3" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={Math.max(6, th * 0.75)} fill={color} /><circle cx={cx} cy={cy} r={Math.max(2.5, th * 0.3)} fill="#fff" /></svg>}
    </div>
  );
}
