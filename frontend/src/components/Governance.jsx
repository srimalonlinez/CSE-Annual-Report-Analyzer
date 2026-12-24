import { useEffect, useState } from "react";
import { api } from "../api";
import { f2 } from "../util";

const initials = (n) => n.replace(/^(mr|mrs|ms|dr|prof|eng|rtd|hon)\.?\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
const TC = { "Executive": "var(--ac)", "Non-Executive": "var(--mut)", "Independent Non-Executive": "var(--up)" };

export function GovernanceView({ g }) {
  const mx = Math.max(...g.holders.map((h) => h.pct ?? 0), 0.0001);
  return (<>
    <div className="card">
      <div className="row" style={{ alignItems: "center" }}><h3 style={{ margin: 0 }}>Board of directors</h3><span className="sm mut">{g.directors.length} members</span></div>
      {g.directors.length ? <div className="dirs">{g.directors.map((d) => (
        <div key={d.name} className="dir"><span className="av2">{initials(d.name)}</span>
          <div style={{ minWidth: 0 }}><div className="dn2">{d.name}</div><div className="sm mut">{d.role}</div>
            {d.type && <span className="pillx tp" style={{ color: TC[d.type] || "var(--mut)", borderColor: TC[d.type] || "var(--bd)" }}>{d.type}</span>}</div></div>))}</div>
        : <div className="sm mut" style={{ marginTop: 8 }}>No directors loaded for this company.</div>}
    </div>
    <div className="card">
      <div className="row" style={{ alignItems: "center" }}><h3 style={{ margin: 0 }}>Top 10 shareholders</h3>
        {g.top_pct != null && <span className="pillx tp" style={{ color: "var(--ac)", borderColor: "var(--ac)" }}>Top 10 hold {f2(g.top_pct)}%</span>}</div>
      {g.holders.length ? <div className="ov"><table className="ft sh"><thead><tr><th>#</th><th>Shareholder</th><th>Shares</th><th>Holding</th></tr></thead>
        <tbody>{g.holders.map((h) => <tr key={h.rank}><td>{h.rank}</td><td style={{ whiteSpace: "normal", minWidth: 180 }}>{h.name}</td><td>{Math.round(h.shares).toLocaleString()}</td>
          <td style={{ minWidth: 130 }}>{h.pct == null ? "—" : <><b>{f2(h.pct)}%</b><div className="hb"><i style={{ width: (h.pct / mx) * 100 + "%" }} /></div></>}</td></tr>)}</tbody></table></div>
        : <div className="sm mut" style={{ marginTop: 8 }}>No shareholders loaded for this company.</div>}
      <div className="sm mut" style={{ marginTop: 8 }}>Source: {g.source === "annual_report" ? "company annual report" : g.source}{g.as_of ? `, as at ${g.as_of}` : ""}. Holdings can change after this date.</div>
    </div>
  </>);
}

export default function Governance({ sym }) {
  const [g, setG] = useState(undefined);
  useEffect(() => { let on = true; setG(undefined); api(`/companies/${sym}/governance`).then((r) => on && setG(r), () => on && setG({ available: false })); return () => { on = false; }; }, [sym]);
  if (g === undefined) return <div className="mut">Loading board and shareholders…</div>;
  if (!g.available) return <div className="card"><h3>Board of directors & top 10 shareholders</h3>
    <div className="sm mut">Not available for this company yet. The board comes from the CSE company profile and the shareholders from the "twenty largest shareholders" table in the company's published reports. The server reads both automatically; a company appears here once its report has been processed.</div></div>;
  return <GovernanceView g={g} />;
}
