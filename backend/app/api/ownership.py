"""Ownership API.

GET /ownership/groups                        listed companies that own stakes in other listed companies, by look-through value
GET /ownership/{symbol}                      who owns the company, the listed companies above and below it, its group
GET /ownership/{symbol}/movements?start&end  how the largest holders changed between two snapshot dates

Everything comes from the largest-shareholder tables in CSE quarterly reports (share_snapshots). The cross-company
state is rebuilt at most every 5 minutes."""
import asyncio
import time
from collections import defaultdict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query

from ..analytics.ownership import (TYPES, discount, fresh, group_of, listed_index, look_through, mix, movements, owners, relation,
                                   stake_edges, timeline, ultimate_parent)
from ..deps import current_user
from ..models import Company, Governance, ShareSnapshot, User

router = APIRouter(prefix="/ownership", tags=["ownership"])
TTL = 300
_cache: dict = {}
_lock = asyncio.Lock()


async def _state():
    hit = _cache.get("state")
    if hit and hit[0] > time.time():
        return hit[1]
    async with _lock:
        hit = _cache.get("state")
        if hit and hit[0] > time.time():
            return hit[1]
        cos = await Company.find_all().to_list()
        info = {}
        for c in cos:
            q = c.quote or {}
            shares = q.get("shares_issued") or (c.shares_m * 1e6 if c.shares_m else None)
            price = q.get("price")
            info[c.symbol] = {"name": c.name, "sector": c.sector, "shares": shares,
                              "mcap": q.get("mcap") or (price * shares if price and shares else None)}
        listed = listed_index([(c.symbol, c.name) for c in cos])
        by = defaultdict(list)
        for s in await ShareSnapshot.find_all().sort("+as_of").to_list():
            by[s.symbol].append(s)
        today, latest = date.today(), {}
        for sym, ss in by.items():
            if fresh(ss[-1].as_of, today):
                latest[sym] = (ss[-1].as_of, owners(ss[-1].holders, listed, (info.get(sym) or {}).get("shares")))
        state = {"info": info, "listed": listed, "by": by, "latest": latest, "edges": stake_edges(latest),
                 "mcap": {s: i["mcap"] for s, i in info.items()}}
        _cache["state"] = (time.time() + TTL, state)
        return state


def _name(st, sym):
    return (st["info"].get(sym) or {}).get("name", sym)


@router.get("/groups")
async def groups(limit: int = Query(40, ge=1, le=200), _: User = Depends(current_user)):
    st = await _state()
    rows = []
    for parent in {e["parent"] for e in st["edges"]}:
        kids, lt = look_through(parent, st["edges"], st["mcap"])
        own = st["mcap"].get(parent)
        rows.append({"symbol": parent, "name": _name(st, parent), "sector": (st["info"].get(parent) or {}).get("sector"),
                     "stakes": len(kids), "controls": sum(1 for k in kids if (k["pct"] or 0) > 50), "look_through": lt, "mcap": own,
                     "discount": discount(own, lt), "top": [{"symbol": k["child"], "name": _name(st, k["child"]), "pct": k["pct"]} for k in kids[:3]]})
    rows.sort(key=lambda r: -(r["look_through"] or 0))
    return {"groups": rows[:limit], "companies_with_snapshots": len(st["latest"]), "links": len(st["edges"])}


@router.get("/{symbol}")
async def ownership(symbol: str, _: User = Depends(current_user)):
    st = await _state()
    co = st["info"].get(symbol)
    if not co:
        raise HTTPException(404, "Company not found")
    ss, notes = st["by"].get(symbol, []), []
    snap = ss[-1] if ss else None
    if snap:
        rows, as_of = owners(snap.holders, st["listed"], co["shares"]), snap.as_of
    else:   # no dated snapshot yet: the latest list the Info tab shows, if any
        g = await Governance.find_one(Governance.symbol == symbol)
        rows, as_of = (owners(g.shareholders, st["listed"], co["shares"]) if g and g.shareholders else []), (g.as_of if g else None)
        if rows:
            notes.append("Only one undated shareholder list is stored for this company so far, so movements are not available yet.")
    stale = bool(as_of) and not fresh(str(as_of), date.today())
    if stale:
        notes.append(f"The latest stored shareholder list is as at {as_of}, more than 18 months ago; it is left out of the group map.")
    edges = st["edges"]
    parents = []
    for r in rows:
        if r["type"] == "listed" and r["symbol"] != symbol:
            up = [{"symbol": x["symbol"], "name": x["name"], "pct": x["pct"], "relation": relation(x["pct"])}
                  for x in (st["latest"].get(r["symbol"], (None, []))[1]) if x["type"] == "listed" and x["symbol"] != r["symbol"]]
            parents.append({"symbol": r["symbol"], "name": _name(st, r["symbol"]), "pct": r["pct"], "relation": relation(r["pct"]), "above": up})
    kids, lt = look_through(symbol, edges, st["mcap"])
    children = [{"symbol": k["child"], "name": _name(st, k["child"]), "sector": (st["info"].get(k["child"]) or {}).get("sector"),
                 "pct": k["pct"], "value": k["value"], "relation": k["relation"], "as_of": k["as_of"]} for k in kids]
    chain = ultimate_parent(symbol, edges)
    members = group_of(symbol, edges)
    group = []
    for m in sorted(members - {symbol}, key=lambda s: _name(st, s)):
        links = [{"symbol": e["parent"], "name": _name(st, e["parent"]), "pct": e["pct"]} for e in edges
                 if e["child"] == m and e["parent"] in members and (e["pct"] or 0) >= 20]
        group.append({"symbol": m, "name": _name(st, m), "sector": (st["info"].get(m) or {}).get("sector"), "held_by": links})
    known = [r["pct"] for r in rows if r["pct"] is not None]
    return {"symbol": symbol, "name": co["name"], "as_of": as_of, "stale": stale, "dates": [s.as_of for s in ss],
            "date_source": snap.date_source if snap else None, "public_pct": snap.public_pct if snap else None,
            "public_holders": snap.public_holders if snap else None, "owners": rows, "mix": mix(rows),
            "top_pct": sum(known) if known else None, "parents": parents, "children": children, "look_through": lt or None,
            "mcap": co["mcap"], "discount": discount(co["mcap"], lt), "ultimate": [{"symbol": s, "name": _name(st, s)} for s in chain[1:]],
            "group": group, "types": TYPES, "notes": notes}


@router.get("/{symbol}/movements")
async def holder_movements(symbol: str, start: str | None = None, end: str | None = None, _: User = Depends(current_user)):
    st = await _state()
    co = st["info"].get(symbol)
    if not co:
        raise HTTPException(404, "Company not found")
    ss = st["by"].get(symbol, [])
    dates = [s.as_of for s in ss]
    public = [{"as_of": s.as_of, "public_pct": s.public_pct, "public_holders": s.public_holders} for s in ss]
    if len(ss) < 2:
        return {"enough": False, "dates": dates, "public": public}
    end = end or dates[-1]
    start = start or dates[dates.index(end) - 1 if end in dates and dates.index(end) > 0 else -2]
    if start not in dates or end not in dates or start >= end:
        raise HTTPException(422, "Pick two snapshot dates, the first earlier than the second")
    snap = {s.as_of: s for s in ss}
    own = lambda d: owners(snap[d].holders, st["listed"], co["shares"])  # noqa: E731
    rows, summary = movements(own(start), own(end))
    tl = timeline([(s.as_of, owners(s.holders, st["listed"], co["shares"])) for s in ss[-12:]])
    return {"enough": True, "dates": dates, "start": start, "end": end, "rows": rows, "summary": summary, "timeline": tl, "public": public}
