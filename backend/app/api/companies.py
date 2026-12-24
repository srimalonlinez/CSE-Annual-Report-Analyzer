from fastapi import APIRouter, Depends, HTTPException, Query

from ..analytics.forecast import forecast
from ..analytics.indicators import analyse, ann_vol, max_drawdown
from ..analytics.snapshot import base_snapshot, overlay_quote
from ..deps import current_user
import asyncio
import time
from datetime import datetime, timezone

import numpy as np
from fastapi.concurrency import run_in_threadpool

from ..analytics.ai_forecast import MIN_SESSIONS as AI_MIN, ai_forecast

from ..analytics.forecast import SECTOR_PE
from ..analytics.fundamentals import build
from ..analytics.technicals import MIN_BARS as TECH_MIN, compute
from ..ingest import live as livemod
from ..ingest import reports as reportsmod
from ..ingest.cse import CSEClient, normalize_ticks
from ..ingest.flow import pressure
from ..analytics.governance import top_holders
from ..models import Company, Financials, Governance, Price, User

router = APIRouter(prefix="/companies", tags=["companies"])
_cache: dict = {}  # tiny in-process cache: key -> (expires_at, value)


def _cached(key, ttl, value=None):
    hit = _cache.get(key)
    if value is None:
        return hit[1] if hit and hit[0] > time.time() else None
    _cache[key] = (time.time() + ttl, value)
    return value


async def _market_total():
    hit = _cached("mcap_total", 600)
    if hit:
        return hit
    cos = await Company.find(Company.quote != None).to_list()  # noqa: E711
    return _cached("mcap_total", 600, sum((c.quote or {}).get("mcap") or 0 for c in cos) or 1)
MIN_BARS = 200


async def _company(symbol: str):
    co = await Company.find_one(Company.symbol == symbol)
    if not co:
        raise HTTPException(404, "Company not found")
    return co


async def _rows(symbol: str):
    return await Price.find(Price.symbol == symbol).sort("date").to_list()


def _bars(rows):
    return {k: [getattr(r, k) for r in rows] for k in ("c", "h", "l", "v")}


@router.get("")
async def list_companies(sector: str | None = None, q: str | None = None):
    cos = await Company.find({"sector": sector} if sector else {}).sort("name").to_list()
    if q:
        cos = [c for c in cos if q.lower() in c.name.lower() or q.lower() in c.symbol.lower()]
    return [{"symbol": c.symbol, "name": c.name, "sector": c.sector,
             "price": (c.quote or {}).get("price"), "change_pct": (c.quote or {}).get("change_pct")} for c in cos]


@router.get("/{symbol}/analysis")
async def analysis(symbol: str, _: User = Depends(current_user)):
    co, rows = await _company(symbol), []
    rows = await _rows(symbol)
    hist = len(rows) >= MIN_BARS
    if hist:
        a = analyse(co, _bars(rows))
    elif co.quote:
        a = base_snapshot(co)
    else:
        raise HTTPException(422, "No market data for this company yet. Run: python -m app.ingest.run quotes")
    if co.quote:
        a = overlay_quote(a, co.quote, co.eps)
    if co.quote and a.get("mcap"):
        a["market_share"] = co.quote.get("mcap_pct") or a["mcap"] / await _market_total() * 100
    return a | {"stock_id": co.stock_id, "history": hist, "bars": len(rows), "data_source": co.data_source,
                "as_of": rows[-1].date.date().isoformat() if rows else None,
                "quote_at": co.quote_at.isoformat() if co.quote_at else None}


@router.get("/{symbol}/forecast")
async def forecast_(symbol: str, rf: float = Query(9, ge=0, le=50), pe: float | None = Query(None, gt=0, le=100),
                    _: User = Depends(current_user)):
    co = await _company(symbol)
    rows = await _rows(symbol)
    q = co.quote or {}
    if len(rows) < TECH_MIN:
        return {"enough": False, "bars": len(rows), "need": TECH_MIN}
    c, h, l, v = (np.array(x) for x in _bars(rows).values())
    last = float(q["price"]) if q.get("price") else float(c[-1])
    turn = float(np.mean(v[-60:] * c[-60:]))
    eps = None
    fin = await Financials.find_one(Financials.symbol == symbol)
    if fin:
        shares = q.get("shares_issued") or (co.shares_m * 1e6 if co.shares_m else None)
        fb = build(fin, last, shares, q.get("mcap") or (last * shares if shares else None),
                   [(r.date.date().isoformat(), r.c) for r in rows])
        eps = (fb.get("valuation") or {}).get("eps")
    out = forecast(symbol, co.sector, last, ann_vol(c[-252:]), max_drawdown(c[-252:]), eps,
                   1e6 / (.15 * turn) if turn > 0 else 9999.0, rf, pe, h, l)
    return out | {"enough": True, "has_eps": bool(eps and eps > 0)}


_tasks: set = set()  # keeps background tasks referenced until they finish
_od: dict = {}  # symbol -> {"state": "running" | "done", "at": epoch seconds, "note": str}  (on-demand report loading)


async def _load_reports(symbol):
    st = _od[symbol]
    client = CSEClient(delay=0.3)
    try:
        info = {}
        n, ok = await asyncio.wait_for(reportsmod.sync_reports(client, 8, say=lambda m: None, symbols=[symbol], since_days=800, stats=info), 240)
        if n:
            st["note"] = f"{n} report(s) read, {ok} stored"
        elif not info.get("for_these_companies"):
            st["note"] = f"the CSE lists no financial report for this company in the last 2 years ({info.get('financial', 0)} reports listed for all companies)"
        else:
            st["note"] = "all of this company's reports were already read and none could be parsed yet"
    except Exception as e:  # shown to the user; the scheduler keeps trying in the background
        st["note"] = f"could not read reports ({type(e).__name__})"
    finally:
        await client.aclose()
        st["state"], st["at"] = "done", time.time()


def _kick_reports(symbol):
    """Opening a company that has no statements yet starts reading its reports from the CSE right away (at most one run
    per company every 30 minutes, three at a time), instead of waiting for the scheduler to reach it."""
    st = _od.get(symbol)
    now = time.time()
    if st is None or (st["state"] == "done" and now - st["at"] > 1800):
        if sum(1 for v in _od.values() if v["state"] == "running") < 3:
            st = _od[symbol] = {"state": "running", "at": now, "note": ""}
            t = asyncio.get_running_loop().create_task(_load_reports(symbol))
            _tasks.add(t)
            t.add_done_callback(_tasks.discard)
    return {"state": st["state"], "note": st["note"]} if st else {"state": "queued", "note": "busy, will retry"}


@router.get("/{symbol}/financials")
async def financials(symbol: str, _: User = Depends(current_user)):
    co = await _company(symbol)
    fin = await Financials.find_one(Financials.symbol == symbol)
    rows = await _rows(symbol)
    bars = [(r.date.date().isoformat(), r.c) for r in rows]
    q = co.quote or {}
    price = q.get("price") or (rows[-1].c if rows else None)
    shares = q.get("shares_issued") or (co.shares_m * 1e6 if co.shares_m else None)
    mcap = q.get("mcap") or (price * shares if price and shares else None)
    if not fin:
        return {"available": False, "sync": _kick_reports(symbol)}
    return {"available": True, "source": fin.source, "currency": fin.currency,
            "updated_at": fin.updated_at.isoformat()} | build(fin, price, shares, mcap, bars)


@router.get("/{symbol}/intraday")
async def intraday(symbol: str, _: User = Depends(current_user)):
    co = await _company(symbol)
    if not co.stock_id:
        raise HTTPException(404, "No CSE id for this company yet")
    hit = _cached(f"tick:{symbol}", 60)
    if hit:
        return hit
    client = CSEClient(delay=0)
    try:
        ticks = normalize_ticks(await client.post("companyChartDataByStock", stockId=co.stock_id, period=1))
    except Exception as e:
        raise HTTPException(502, f"Intraday feed unavailable ({str(e)[:80]})")
    finally:
        await client.aclose()
    return _cached(f"tick:{symbol}", 60, {"ticks": ticks})


def valuation_tag(pe, sector):
    """Rule: P/E below 0.8x the sector reference = UNDERVALUED, above 1.25x = OVERVALUED."""
    ref = SECTOR_PE.get(sector, 8)
    if pe is None or pe <= 0:
        return {"tag": "N/A", "detail": "Needs real earnings data (EPS)"}
    tag = "UNDERVALUED" if pe < .8 * ref else "OVERVALUED" if pe > 1.25 * ref else "FAIRLY VALUED"
    return {"tag": tag, "detail": f"P/E {pe:.1f} vs sector reference {ref:g} (under 0.8x or over 1.25x triggers a label)"}


@router.get("/{symbol}/technicals")
async def technicals(symbol: str, tf: str = Query("1M", pattern="^(Day|1M|6M|1Y)$"),
                     _: User = Depends(current_user)):
    co = await _company(symbol)
    rows = await _rows(symbol)
    q = co.quote or {}
    if len(rows) < TECH_MIN:
        return {"enough": False, "bars": len(rows), "need": TECH_MIN}
    c, h, l, v = (np.array(x) for x in _bars(rows).values())
    out = compute(c, h, l, v, tf, q.get("turnover") or None) | {"enough": True}
    pe = pb = eps = dy = None
    fin = await Financials.find_one(Financials.symbol == symbol)
    if fin:
        price = q.get("price") or float(c[-1])
        shares = q.get("shares_issued") or (co.shares_m * 1e6 if co.shares_m else None)
        fb = build(fin, price, shares, q.get("mcap") or (price * shares if shares else None),
                   [(r.date.date().isoformat(), r.c) for r in rows])
        val = fb.get("valuation") or {}
        pe, pb, eps, dy = val.get("pe"), val.get("pb"), val.get("eps"), (fb.get("dividends") or {}).get("yield")
    out["valuation"] = valuation_tag(pe, co.sector)
    out["quick"] = {"atr": out["atr"], "beta": q.get("beta_aspi"), "pe": pe, "pb": pb, "eps": eps, "div_yield": dy}
    return out


@router.get("/{symbol}/ai-forecast")
async def ai_forecast_(symbol: str, rf: float = Query(9, ge=0, le=50), _: User = Depends(current_user)):
    co = await _company(symbol)
    rows = await _rows(symbol)
    q = co.quote or {}
    if len(rows) < AI_MIN:
        return {"enough": False, "bars": len(rows), "need": AI_MIN}
    c, h, l, v = (np.array(x) for x in _bars(rows).values())
    last = float(q["price"]) if q.get("price") else float(c[-1])
    key = f"ai:{symbol}:{rf}:{len(rows)}:{round(last, 2)}"
    hit = _cached(key, 600)
    if hit:
        return hit
    out = await run_in_threadpool(ai_forecast, symbol, c, h, l, v, last, rf)
    return _cached(key, 600, out)


@router.get("/{symbol}/live")
async def live(symbol: str, _: User = Depends(current_user)):
    """Latest price, today's totals and the estimated buy/sell flow. While the market is live it refreshes a quote
    older than 15 s on demand, so the number a user sees is at most a few seconds old (if the CSE feed answers)."""
    co = await _company(symbol)
    now = datetime.now(timezone.utc)
    st = livemod.market_status(now)
    livemod.mark_hot(symbol)
    error = None
    if st["live"] and livemod.needs_refresh(now, co.quote_at):
        try:
            await asyncio.wait_for(livemod.refresh_symbol(co), 8)
        except Exception as e:
            error = "Live refresh failed: " + str(e)[:140]
    q = co.quote
    if not q:
        raise HTTPException(404, "No quote for this company yet")
    age = (now - livemod.jobs.utc(co.quote_at)).total_seconds() if co.quote_at else None
    return {"symbol": symbol, "price": q["price"], "prev": q["prev"], "change": q["change"], "change_pct": q["change_pct"],
            "hi": q.get("hi"), "lo": q.get("lo"), "volume": q["volume"], "trades": q["trades"], "turnover": q["turnover"],
            "mcap": q.get("mcap"), "quote_at": co.quote_at.isoformat() if co.quote_at else None, "age_seconds": age,
            "market": st, "stale": bool(st["live"] and (age is None or age > 90)), "error": error,
            "flow": pressure(q.get("flow")), "flow_day": (q.get("flow") or {}).get("day"),
            "tape": list(reversed((q.get("tape") or [])[-15:]))}


@router.get("/{symbol}/governance")
async def governance(symbol: str, _: User = Depends(current_user)):
    co = await _company(symbol)
    g = await Governance.find_one(Governance.symbol == symbol)
    if not g:
        return {"available": False}
    q = co.quote or {}
    issued = q.get("shares_issued") or (co.shares_m * 1e6 if co.shares_m else None)
    return {"available": True, "source": g.source, "as_of": g.as_of, "directors": g.directors,
            "updated_at": g.updated_at.isoformat(), "shares_issued": issued, **top_holders(g.shareholders, issued)}
