import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { api } from "../api";
import { nx, sg } from "../util";
import { Estimates, ForecastChart } from "./Forecast";
import { Loading, Notice, Section } from "./kit";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const badgeTone = (n) => (n >= 0 ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down");

export function AiForecastView({ data }) {
  const rows = useMemo(() => data.dates.map((_, m) => ({ m, min: data.min_path[m], avg: data.avg_path[m], max: data.max_path[m] })), [data]);
  const p = data.pct, mdl = data.model || {};
  const [y, mo, dd] = data.dates[0].split("-").map(Number);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Notice title="AI estimates, not predictions or financial advice.">
        A {mdl.name || "machine-learning"} model trained on this stock's own past price history ({mdl.train_rows ?? "–"} sessions) simulates {mdl.paths ?? "–"} possible
        12-month paths. Min / Max are the 10th / 90th percentile and Avg is the mean. The model cannot know about earnings, news or market shocks, and past patterns may not repeat.
      </Notice>
      <Section title="Price forecast" description={`12-month outlook · AI model · from ${nx(data.current_price)} on ${MON[mo - 1]} ${dd}, ${y}`}
        action={<Badge variant="outline" className={badgeTone(p.avg)}>{sg(p.avg)} avg</Badge>}>
        <ForecastChart rows={rows} price={data.current_price} start={data.dates[0]} />
      </Section>
      <Estimates min={data.min_path[12]} avg={data.avg_path[12]} max={data.max_path[12]} pmin={p.min} pavg={p.avg} pmax={p.max} />
    </div>
  );
}

export default function AiForecast({ d, rf }) {
  const [f, setF] = useState(undefined), [err, setErr] = useState("");
  useEffect(() => { setF(undefined); }, [d.sym]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api(`/companies/${d.sym}/ai-forecast?rf=${rf}`).then((r) => live && (setF(r), setErr("")), (e) => live && setErr(e.message));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [d.sym, rf]);
  if (err) return <Notice error>{err}</Notice>;
  if (!f) return <Loading label="Training model…" />;
  if (f.enough === false) return <Notice>Not enough price history for the AI model yet ({f.bars} of {f.need} sessions needed).</Notice>;
  return <AiForecastView data={f} />;
}
