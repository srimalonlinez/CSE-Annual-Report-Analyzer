import Governance from "./Governance";
import { f2, sg, seed } from "../util";
/* ---- UI PARTS ---- */
const K=({k,v,c})=><div><div className="k">{k}</div><div className={"v "+(c||"")}>{v}</div></div>;
const Range=({lo,hi,v,label})=>{const p=Math.max(0,Math.min(100,(v-lo)/((hi-lo)||1)*100));return <div style={{marginBottom:12}}><div className="row sm"><span>{label}</span><span className="mut">{p.toFixed(0)}% of range</span></div><div className="sl"><i style={{left:p+"%"}}/></div><div className="row sm mut"><span>Rs. {f2(lo)}</span><span>Rs. {f2(hi)}</span></div></div>};
const Line=({data,lines=[],h=170})=>{const W=600,all=[...data,...lines.map(l=>l.y)],mn=Math.min(...all),mx=Math.max(...all),X=i=>i/(data.length-1)*W,Y=v=>h-(v-mn)/(mx-mn||1)*(h-10)-5;
return <svg viewBox={`0 0 ${W} ${h}`}><polyline fill="none" stroke="var(--ac)" strokeWidth="2" points={data.map((v,i)=>X(i)+","+Y(v)).join(" ")}/>{lines.map(l=><g key={l.n}><line x1="0" x2={W} y1={Y(l.y)} y2={Y(l.y)} stroke={l.c} strokeDasharray="4 4"/><text x="4" y={Y(l.y)-3} fontSize="11" fill={l.c}>{l.n}</text></g>)}</svg>};
const Gauge=({score,label})=>{const col=score>.25?"var(--up)":score<-.25?"var(--dn)":"var(--wr)";return <div><div className="sl" style={{height:10}}><i style={{left:(score+1)/2*100+"%",background:col,top:-2,width:14}}/></div><div className="row sm mut"><span>Sell</span><span>Neutral</span><span>Buy</span></div><div style={{marginTop:6}} className="v" ><span className="pill" style={{color:col}}>{label}</span></div></div>};
const lab=s=>s>.5?"Strong Buy":s>.15?"Buy":s<-.5?"Strong Sell":s<-.15?"Sell":"Neutral";
/* ---- TABS ---- */
function Snapshot({d}){const up=d.chg>=0,liq=d.exitDays<=2?["High","up"]:d.exitDays<=10?["Medium","wr"]:["Low","dn"];
return <>
<div className="card"><div className="row" style={{alignItems:"flex-end",flexWrap:"wrap"}}><div><div className="k">Last traded price</div><div className="big">Rs. {f2(d.last)}</div></div>
<div className={"v "+(up?"up":"dn")}>{up?"▲":"▼"} {f2(Math.abs(d.chg))} ({sg(d.chgP)})</div></div>
{d.c.length>1?<><Line data={d.c.slice(-60)} lines={[{n:"Prev close "+f2(d.prev),y:d.prev,c:"var(--mut)"}]}/><div className="k sm">Last 60 daily closes</div></>:<div className="k sm" style={{marginTop:8}}>Previous close Rs. {f2(d.prev)}. The price chart appears once daily history is stored.</div>}</div>
<div className="card"><h3>Price ranges</h3><Range label="Day range" lo={d.dayLo} hi={d.dayHi} v={d.last}/>{d.hi52!=null&&<Range label="52-week range" lo={d.lo52} hi={d.hi52} v={d.last}/>}{d.hiY!=null&&<Range label="YTD range" lo={d.loY} hi={d.hiY} v={d.last}/>}</div>
<div className="card"><h3>Trading activity</h3><div className="g"><K k="Previous close" v={"Rs. "+f2(d.prev)}/><K k="Volume" v={d.vol.toLocaleString()+" shares"}/><K k="Total trades" v={d.trades}/><K k="Turnover" v={"Rs. "+f2(d.turn)}/></div></div>
<div className="card"><h3>Liquidity (new)</h3><div className="g"><K k="Avg daily turnover (60d)" v={"Rs. "+Math.round(d.turnAvg).toLocaleString()}/><K k="Days to exit Rs. 1M (15% participation)" v={d.exitDays.toFixed(1)}/><K k="Liquidity badge" v={liq[0]} c={liq[1]}/></div></div>
<div className="card"><h3>Capital & size</h3><div className="g"><K k="Market cap" v={d.mcap==null?"—":"Rs. "+f2(d.mcap/1e9)+" B"}/><K k="Shares issued" v={d.sh==null?"—":f2(d.sh)+" M"}/><K k="ISIN" v={d.isin||"—"}/><K k="ASI beta" v={d.beta_aspi==null?"—":f2(d.beta_aspi)}/><K k="S&P SL20 beta" v={d.beta_sl20==null?"—":f2(d.beta_sl20)}/><K k="P/E (price ÷ EPS)" v={f2(d.pe)}/><K k="EPS (annual)" v={f2(d.eps)}/><K k="Est. dividend yield" v={d.div==null?"—":f2(d.div)+"%"}/></div></div></>}
function Technicals({d}){if(d.history===false)return <div className="card"><h3>Technicals</h3><div className="mut sm">Price history is still loading automatically ({d.bars} of 200 daily sessions stored). The server fills this in on its own and adds one session every trading day.</div></div>;const sc=(d.buy-d.sell)/d.sig_.length,conf=Math.abs(d.buy-d.sell)/d.sig_.length*100,thin=d.exitDays>10;
return <>{thin&&<div className="warn">Low liquidity: signals on thinly traded stocks are less reliable.</div>}
<div className="card"><h3>Overall sentiment</h3><Gauge score={sc} label={lab(sc)}/><div className="sm mut" style={{marginTop:8}}>{d.buy} Buy • {d.neu} Neutral • {d.sell} Sell &nbsp;|&nbsp; Consensus strength {conf.toFixed(1)}%</div>
<div className="ov"><table style={{marginTop:8}}><tbody>{d.sig_.map(s=><tr key={s[0]}><td>{s[0]}</td><td className={s[1]>0?"up":s[1]<0?"dn":"wr"}>{s[1]>0?"Buy":s[1]<0?"Sell":"Neutral"}</td></tr>)}</tbody></table></div></div>
<div className="card"><h3>Moving averages & Bollinger Bands</h3><div className="g"><K k="SMA 20" v={"Rs. "+f2(d.s20)}/><K k="SMA 50" v={"Rs. "+f2(d.s50)}/><K k="SMA 200" v={"Rs. "+f2(d.s200)}/><K k="Trend state" v={d.s50<d.s200?"Bearish (50 < 200)":"Bullish (50 > 200)"} c={d.s50<d.s200?"dn":"up"}/></div>
<div className="sm" style={{marginTop:8}}>{d.cross?<span className="pill wr">Crossover in last 5 sessions</span>:<span className="mut">No SMA50/200 crossover in last 5 sessions (alert fires on the event, not the state)</span>}</div>
<div style={{marginTop:12}}><Range label="Position in Bollinger channel" lo={d.bb.lo} hi={d.bb.up} v={d.last}/></div></div>
<div className="card"><h3>Oscillators & volatility</h3><div className="g"><K k="RSI (14)" v={d.R.toFixed(1)+(d.R<30?" · Oversold":d.R>70?" · Overbought":" · Neutral")}/><K k="MACD line" v={d.macd.toFixed(3)}/><K k="Signal line" v={d.sig.toFixed(3)}/><K k="Histogram" v={(d.macd-d.sig).toFixed(3)} c={d.macd-d.sig>=0?"up":"dn"}/><K k="ATR (14)" v={d.A.toFixed(2)}/><K k="6M volume trend" v={sg(d.vtr)} c={d.vtr>=0?"up":"dn"}/></div></div></>}

function Info({d}){const hasFin=d.eps!=null&&d.sh!=null;const net=d.eps*d.sh*1e6,rev=net/(.08+(seed(d.sym)%10)/100),opi=net/.75,exp=rev-opi,tax=opi-net,mx=rev,
bars=[["Revenue",0,rev,"var(--up)"],["Expenses",rev-exp,rev,"var(--dn)"],["Op income",0,opi,"var(--ac)"],["Tax & adj",net,opi,"var(--dn)"],["Net income",0,net,"var(--ac)"]],
val=[rev,exp,opi,tax,net],Y=v=>150-v/mx*140;
return <>
<div className="card"><h3>Corporate information</h3><div className="g"><K k="Company" v={d.name}/><K k="Symbol" v={d.sym}/><K k="Sector" v={d.sec}/><K k="Financial year end" v="Connect data source"/><K k="Auditors" v="Connect data source"/><K k="Registered office" v="Connect data source"/></div></div>
{hasFin?<div className="card"><h3>Revenue to profit (illustrative, Rs. billions)</h3><svg viewBox="0 0 600 175">{bars.map((b,i)=><g key={b[0]}><rect x={i*120+20} width="80" y={Y(b[2])} height={Math.max(2,Y(b[1])-Y(b[2]))} fill={b[3]} rx="3"/><text x={i*120+60} y="168" fontSize="12" textAnchor="middle" fill="var(--mut)">{b[0]}</text><text x={i*120+60} y={Y(b[2])-4} fontSize="11" textAnchor="middle" fill="var(--tx)">{f2(val[i]/1e9)}</text></g>)}</svg></div>:<div className="card"><h3>Revenue to profit</h3><div className="mut sm">Financial statements are not loaded for this company yet.</div></div>}
<Governance sym={d.sym}/></>}

export { K, Range, Line, Gauge, Snapshot, Technicals, Info };
