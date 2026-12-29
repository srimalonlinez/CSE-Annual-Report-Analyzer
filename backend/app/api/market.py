"""Market-wide pages.

GET /market/overview   indices, market summary, foreign flows, breadth, movers and sectors (refreshed at most once a minute)
GET /market/calendar   dividend dates and recently published financial reports
GET /screener          every company's comparison measures, ranked within its sector, for filtering in the browser"""
import asyncio
import re
import time
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query

from ..analytics.compare import metric_defs
from ..analytics.market import breadth, movers, sector_stats
from ..deps import current_user
from ..ingest import live as livemod
from ..ingest import reports as reportsmod
from ..ingest.cse import CSEClient
from ..models import Company, Financials, User
from . import compare as comparemod

router = APIRouter(tags=["market"])
COLOMBO = timezone(timedelta(hours=5, minutes=30))
_cache: dict = {}
_lock = asyncio.Lock()


def _get(key):
    hit = _cache.get(key)
    return hit[1] if hit and hit[0] > time.time() else None


def _put(key, value, ttl):
    _cache[key] = (time.time() + ttl, value)
    return value


def _ms(v):
    return datetime.fromtimestamp(v / 1000, tz=timezone.utc).isoformat() if v else None


async def _cse(client, endpoint):
    try:
        return await client.post(endpoint)
    except Exception:   # the unofficial feed can fail; the page shows what it has
        return None


def _index(raw):
    if not isinstance(raw, dict) or raw.get("value") is None:
        return None
    return {"value": raw["value"], "change": raw.get("change"), "change_pct": raw.get("percentage"), "high": raw.get("highValue"),
            "low": raw.get("lowValue"), "at": _ms(raw.get("timestamp"))}


@router.get("/market/overview")
async def overview(_: User = Depends(current_user)):
    hit = _get("overview")
    if hit:
        return hit
    async with _lock:
        hit = _get("overview")
        if hit:
            return hit
        client = CSEClient(delay=0)
        try:
            aspi, snp, summ, daily, sectors = [await _cse(client, e) for e in ("aspiData", "snpData", "marketSummery", "dailyMarketSummery", "allSectors")]
        finally:
            await client.aclose()
        d = None
        if isinstance(daily, list) and daily:
            d = daily[0][0] if isinstance(daily[0], list) and daily[0] else daily[0] if isinstance(daily[0], dict) else None
        cos = [{"symbol": c.symbol, "name": c.name, "sector": c.sector, "quote": c.quote} for c in await Company.find_all().to_list()]
        fp, fs = (d or {}).get("equityForeignPurchase"), (d or {}).get("equityForeignSales")
        out = {
            "market": livemod.market_status(datetime.now(timezone.utc)),
            "indices": {"aspi": _index(aspi), "snp": _index(snp)},
            "today": None if not isinstance(summ, dict) else {"turnover": summ.get("tradeVolume"), "volume": summ.get("shareVolume"),
                                                               "trades": summ.get("trades"), "at": _ms(summ.get("tradeDate"))},
            "daily": None if not d else {"date": _ms(d.get("tradeDate")), "pe": d.get("per"), "pbv": d.get("pbv"), "dy": d.get("dy"),
                                         "mcap": d.get("marketCap"), "turnover": d.get("marketTurnover"), "foreign_buy": fp, "foreign_sell": fs,
                                         "foreign_net": None if fp is None or fs is None else fp - fs, "listed": d.get("listedCompanyNumber"),
                                         "traded": d.get("tradeCompanyNumber"), "foreign_holding_value": d.get("cdsMarketValueForeign"),
                                         "total_holding_value": d.get("cdsMarketValueTotal")},
            "sector_indices": [{"name": s.get("name"), "index": s.get("indexName"), "value": s.get("indexValue"), "change_pct": s.get("percentage"),
                                "turnover": s.get("sectorTurnoverToday"), "trades": s.get("sectorTradeToday")}
                               for s in (sectors or []) if isinstance(s, dict) and s.get("indexValue")],
            "breadth": breadth(cos), "movers": movers(cos), "sectors": sector_stats(cos),
        }
        return _put("overview", out, 60)


@router.get("/market/calendar")
async def calendar(days: int = Query(60, ge=7, le=365), _: User = Depends(current_user)):
    key = f"calendar:{days}"
    hit = _get(key)
    if hit:
        return hit
    cos = {c.symbol: c for c in await Company.find_all().to_list()}
    today = datetime.now(COLOMBO).date()
    lo, events = today - timedelta(days=days), []
    for f in await Financials.find({"dividends.0": {"$exists": True}}).to_list():
        co = cos.get(f.symbol)
        for dv in f.dividends:
            for field, kind in (("ex_date", "Ex-dividend"), ("record_date", "Record date"), ("pay_date", "Dividend payment")):
                v = str(dv.get(field) or "")[:10]
                if re.match(r"\d{4}-\d{2}-\d{2}$", v) and date.fromisoformat(v) >= lo:
                    events.append({"date": v, "kind": kind, "symbol": f.symbol, "name": co.name if co else f.symbol,
                                   "sector": co.sector if co else None, "detail": f"Rs. {dv['dps']:g} per share" if dv.get("dps") else ""})
    client = CSEClient(delay=0)
    try:
        rows = await reportsmod.list_reports(client, max(days, 45), None, say=lambda m: None)
    except Exception:
        rows = []
    finally:
        await client.aclose()
    names = [(s, c.name) for s, c in cos.items()]
    for r in rows:
        m = re.search(r"_(\d{13})", str(r.get("path") or ""))
        if not m or not reportsmod.is_financial_report(r.get("fileText")):
            continue
        up = datetime.fromtimestamp(int(m.group(1)) / 1000, tz=COLOMBO).date()
        sym = reportsmod.symbol_for(r.get("symbol"), r.get("name"), names)
        if sym and lo <= up <= today:
            events.append({"date": up.isoformat(), "kind": "Report published", "symbol": sym, "name": cos[sym].name, "sector": cos[sym].sector,
                           "detail": str(r.get("fileText") or "").strip(), "url": reportsmod.CDN + str(r["path"]).lstrip("/")})
    events.sort(key=lambda e: (e["date"], e["kind"], e["name"]), reverse=True)
    return _put(key, {"today": today.isoformat(), "from": lo.isoformat(), "events": events}, 600)


@router.get("/screener")
async def screener(_: User = Depends(current_user)):
    hit = _get("screener")
    if hit:
        return hit
    sectors = [s for s in await Company.get_motor_collection().distinct("sector") if s]
    rows, stats = [], {}
    for sec in sorted(sectors):
        t = await comparemod._sector(sec)
        stats[sec] = t["stats"]
        for sym, r in t["rows"].items():
            rows.append({k: r[k] for k in ("symbol", "name", "sector", "values", "periods", "has_statements", "sessions")} | {"ranks": t["ranks"].get(sym, {})})
    return _put("screener", {"metrics": metric_defs(), "rows": rows, "sectors": stats}, 300)
