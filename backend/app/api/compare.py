"""Peer comparison API.

GET /compare?symbols=A,B,C&period=6M   side-by-side measures (up to 5 companies), sector ranks and a rebased price chart
GET /compare/peers/{symbol}            suggested peers: same sector, closest market value first

Each sector's table is computed once and kept for 5 minutes, so ranks cover every company in the sector without
recomputing them on every request."""
import asyncio
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from ..analytics.compare import (CHART_DAYS, EXIT_SIZE, LIQ_SESSIONS, MAX_COMPANIES, PARTICIPATION, company_metrics,
                                 metric_defs, rank_table, rebase, suggest_peers)
from ..deps import current_user
from ..models import Company, Financials, Governance, Price, User

router = APIRouter(prefix="/compare", tags=["compare"])
SECTOR_TTL, CALENDAR_TTL = 300, 600
_cache: dict = {}   # key -> (expires_at, value)
_locks: dict = {}


def _get(key):
    hit = _cache.get(key)
    return hit[1] if hit and hit[0] > time.time() else None


def _put(key, value, ttl):
    _cache[key] = (time.time() + ttl, value)
    return value


async def _calendar():
    """Market session dates: every date on which any listed company traded, over the stored history."""
    hit = _get("calendar")
    if hit is not None:
        return hit
    dates = await Price.get_motor_collection().distinct("date")
    return _put("calendar", sorted({d.date() for d in dates}), CALENDAR_TTL)


async def _sector(sector):
    key = f"sector:{sector}"
    hit = _get(key)
    if hit:
        return hit
    async with _locks.setdefault(key, asyncio.Lock()):   # one computation per sector, however many requests wait
        hit = _get(key)
        if hit:
            return hit
        cos = await Company.find(Company.sector == sector).to_list()
        syms = [c.symbol for c in cos]
        cal = await _calendar()
        rows = defaultdict(list)
        cursor = Price.get_motor_collection().find({"symbol": {"$in": syms}}, {"_id": 0, "symbol": 1, "date": 1, "c": 1, "v": 1})
        async for r in cursor.sort([("symbol", 1), ("date", 1)]):
            rows[r["symbol"]].append((r["date"].date(), r["c"], r["v"]))
        fins = {f.symbol: f for f in await Financials.find({"symbol": {"$in": syms}}).to_list()}
        govs = {g.symbol: g for g in await Governance.find({"symbol": {"$in": syms}}).to_list()}
        table = [company_metrics(c, rows[c.symbol], cal, fins.get(c.symbol), govs.get(c.symbol)) for c in cos]
        ranks, stats = rank_table(table)
        return _put(key, {"rows": {r["symbol"]: r for r in table}, "ranks": ranks, "stats": stats.get(sector, {}),
                          "closes": {s: [(d, c) for d, c, _ in rs] for s, rs in rows.items()},
                          "at": datetime.now(timezone.utc).isoformat()}, SECTOR_TTL)


@router.get("")
async def compare(symbols: str = Query(..., max_length=400, description="Comma-separated CSE symbols, up to 5"),
                  period: str = Query("6M", pattern="^(3M|6M|1Y)$"), _: User = Depends(current_user)):
    syms = list(dict.fromkeys(s.strip().upper() for s in symbols.split(",") if s.strip()))
    if not syms:
        raise HTTPException(422, "Give at least one company symbol")
    if len(syms) > MAX_COMPANIES:
        raise HTTPException(422, f"Compare up to {MAX_COMPANIES} companies at a time")
    cos = {c.symbol: c for c in await Company.find({"symbol": {"$in": syms}}).to_list()}
    missing = [s for s in syms if s not in cos]
    if missing:
        raise HTTPException(404, "Unknown company: " + ", ".join(missing))
    tables = {sec: await _sector(sec) for sec in dict.fromkeys(cos[s].sector for s in syms)}
    cal = await _calendar()
    start = cal[-1] - timedelta(days=CHART_DAYS[period]) if cal else None
    companies, series, dates = [], {}, []
    for s in syms:
        t = tables[cos[s].sector]
        companies.append(t["rows"][s] | {"ranks": t["ranks"].get(s, {})})
        if start:
            dates, series[s] = rebase(t["closes"].get(s, []), cal, start)
    return {"as_of": cal[-1].isoformat() if cal else None, "computed_at": min(t["at"] for t in tables.values()),
            "metrics": metric_defs(), "companies": companies,
            "sectors": {sec: t["stats"] for sec, t in tables.items()},
            "chart": {"period": period, "dates": [d.isoformat() for d in dates], "series": series},
            "assumptions": {"exit_size": EXIT_SIZE, "participation": PARTICIPATION, "sessions": LIQ_SESSIONS}}


@router.get("/peers/{symbol}")
async def peers(symbol: str, n: int = Query(6, ge=1, le=12), _: User = Depends(current_user)):
    co = await Company.find_one(Company.symbol == symbol)
    if not co:
        raise HTTPException(404, "Company not found")
    t = await _sector(co.sector)
    return {"symbol": symbol, "sector": co.sector, "companies": t["stats"].get("companies", 0),
            "peers": suggest_peers(t["rows"][symbol], list(t["rows"].values()), n)}
