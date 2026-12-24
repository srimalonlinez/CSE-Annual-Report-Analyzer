"""Near-real-time quotes during CSE trading hours (Mon-Fri, Sri Lanka time).

 - A background loop pulls the market-wide `tradeSummary` (one request for every security) about every 20 s while
   the market is live and stores only the securities whose price or volume changed.
 - If that endpoint's shape is not what we expect, the loop falls back to refreshing the companies people are
   viewing right now, one `companyInfoSummery` request each.
 - The API also refreshes the viewed company on demand when its stored quote is older than 15 s.
Public holidays are not modelled: on a holiday the feed simply returns unchanged data.
Outside trading hours nothing is polled; the daily after-close sync still runs."""
import asyncio
import logging
import time
from datetime import datetime, time as dtime, timezone

from ..models import Company, Job
from . import jobs
from .cse import SLT, CSEClient

log = logging.getLogger("uvicorn.error")
PRE_OPEN, OPEN, CLOSE, LAST = dtime(9, 0), dtime(9, 30), dtime(14, 30), dtime(15, 0)
FRESH_SECONDS = 15
CYCLE_SECONDS = 20
HOT_SECONDS, HOT_MAX = 600, 10
_hot: dict = {}
_locks: dict = {}
_sem = asyncio.Semaphore(3)
_client = None


def market_status(now):
    """-> {"state": closed|pre_open|open|closing, "live": bool, "label": str}; now is tz-aware."""
    local = now.astimezone(SLT)
    t = local.time()
    if local.weekday() >= 5:
        return {"state": "closed", "live": False, "label": "Closed (weekend)"}
    if PRE_OPEN <= t < OPEN:
        return {"state": "pre_open", "live": True, "label": "Pre-open"}
    if OPEN <= t < CLOSE:
        return {"state": "open", "live": True, "label": "Market open"}
    if CLOSE <= t < LAST:
        return {"state": "closing", "live": True, "label": "Closing session"}
    return {"state": "closed", "live": False, "label": "Market closed"}


def needs_refresh(now, quote_at, fresh=FRESH_SECONDS):
    return quote_at is None or (now - jobs.utc(quote_at)).total_seconds() >= fresh


def mark_hot(symbol):
    _hot[symbol] = time.time()


def hot_symbols():
    cut = time.time() - HOT_SECONDS
    for s in [s for s, t in _hot.items() if t < cut]:
        del _hot[s]
    return sorted(_hot, key=_hot.get, reverse=True)[:HOT_MAX]


def get_client():
    global _client
    if _client is None:
        _client = CSEClient(delay=0)
    return _client


def merge_summary(old, part):
    """Overlay the fields a tradeSummary row really has onto the stored quote. None if nothing changed."""
    new = dict(old)
    for k, v in part.items():
        new[k] = v
    prev = new.get("prev") or old.get("prev") or new["price"]
    if "change" not in part:
        new["change"] = round(new["price"] - prev, 4)
    if "change_pct" not in part:
        new["change_pct"] = round((new["price"] / prev - 1) * 100, 4) if prev else 0.0
    if all(new.get(k) == old.get(k) for k in ("price", "volume", "trades", "hi", "lo")):
        return None
    return new


async def refresh_symbol(co, force=False):
    """Fetch one quote now if the market is live and the stored one is stale. True if it stored a new quote."""
    now = datetime.now(timezone.utc)
    if not force and not (market_status(now)["live"] and needs_refresh(now, co.quote_at)):
        return False
    lock = _locks.setdefault(co.symbol, asyncio.Lock())
    if lock.locked():
        return False  # another request is already fetching this symbol
    async with lock, _sem:
        await jobs.apply_quote(co, await get_client().quote(co.symbol), now)
    return True


async def bulk_cycle():
    """One tradeSummary request -> update every company whose numbers changed. Returns (changed, seen)."""
    rows = await get_client().trade_summary()
    now, changed = datetime.now(timezone.utc), 0
    for co in await Company.find(Company.quote != None).to_list():  # noqa: E711
        part = rows.get(co.symbol)
        new = merge_summary(co.quote, part) if part else None
        if new:
            await jobs.apply_quote(co, new, now)
            changed += 1
    return changed, len(rows)


async def hot_cycle():
    n = 0
    for sym in hot_symbols():
        co = await Company.find_one(Company.symbol == sym)
        if co:
            try:
                n += await refresh_symbol(co, force=True)
            except Exception as e:
                log.warning("Live refresh %s failed: %s", sym, e)
            await asyncio.sleep(1)
    return n


async def _note(**meta):
    await Job.get_motor_collection().update_one(
        {"name": "live"}, {"$set": {f"meta.{k}": v for k, v in meta.items()} | {"meta.at": datetime.now(timezone.utc)}}, upsert=True)


async def cycle():
    mode, err, n = "bulk", None, 0
    try:
        n, seen = await bulk_cycle()
    except Exception as e:  # any failure (incl. ShapeError): fall back to the companies being viewed
        mode, err = "viewed", str(e)[:200]
        n = await hot_cycle()
    await _note(mode=mode, updated=n, error=err)
    return mode, n


async def loop():
    await asyncio.sleep(10)
    while True:
        try:
            if market_status(datetime.now(timezone.utc))["live"]:
                if await jobs.acquire("live", CYCLE_SECONDS / 60):  # lease expires by itself: one instance per cycle
                    await cycle()
                await asyncio.sleep(CYCLE_SECONDS)
            else:
                await asyncio.sleep(60)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Live cycle failed")
            await asyncio.sleep(CYCLE_SECONDS)
