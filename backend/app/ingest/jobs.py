"""Reusable ingestion jobs (used by the scheduler and the CLI)."""
import logging
from datetime import datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from ..models import Company, Job, Price
from . import flow
from .cse import SLT, CSEClient

log = logging.getLogger("uvicorn.error")
MIN_BARS = 200


def utc(dt):
    return None if dt is None else (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc))


def today_slt():
    n = datetime.now(timezone.utc).astimezone(SLT)
    return datetime(n.year, n.month, n.day, tzinfo=timezone.utc)


# ---- job leases / state -------------------------------------------------------------------
async def acquire(name, minutes):
    col, now = Job.get_motor_collection(), datetime.now(timezone.utc)
    try:
        await col.update_one({"name": name}, {"$setOnInsert": {"locked_until": None}}, upsert=True)
    except DuplicateKeyError:
        pass
    got = await col.find_one_and_update(
        {"name": name, "$or": [{"locked_until": None}, {"locked_until": {"$lte": now}}]},
        {"$set": {"locked_until": now + timedelta(minutes=minutes)}})
    return got is not None


async def release(name, success=False, **meta):
    now = datetime.now(timezone.utc)
    sets = {"locked_until": now, "meta.last_attempt": now, **{f"meta.{k}": v for k, v in meta.items()}}
    if success:
        sets["last_run"] = now
    await Job.get_motor_collection().update_one({"name": name}, {"$set": sets}, upsert=True)


async def get_job(name):
    return await Job.find_one(Job.name == name)


# ---- quotes ---------------------------------------------------------------------------------
async def apply_quote(co, q, now):
    """Store a normalized quote: carries the buy/sell flow forward, keeps today's daily bar current."""
    if co.data_source != "cse":  # a company without real CSE data yet: clear anything stored before so nothing unverified is shown
        await Price.find(Price.symbol == co.symbol).delete()
        co.eps, co.data_source = None, "cse"
    day = now.astimezone(SLT).date().isoformat()
    q = flow.advance(co.quote, q, now, day)
    co.quote, co.quote_at = q, now
    if q.get("mcap") and q.get("price"):
        co.shares_m = round(q["mcap"] / q["price"] / 1e6, 2)
    if q.get("id") and not co.stock_id:
        co.stock_id = q["id"]
    await co.save()
    if q["trades"] > 0:  # store today's bar so history keeps growing even without a backfill
        vals = dict(c=q["price"], h=q["hi"] or q["price"], l=q["lo"] or q["price"], v=q["volume"])
        today = today_slt()
        bar = await Price.find_one(Price.symbol == co.symbol, Price.date == today)
        if bar:
            for k, v in vals.items():
                setattr(bar, k, v)
            await bar.save()
        else:
            await Price(symbol=co.symbol, date=today, **vals).insert()


async def sync_quotes(client, symbols=None, limit=0, say=print):
    cos = await (Company.find({"symbol": {"$in": symbols}}) if symbols else Company.find_all()).to_list()
    cos = cos[:limit] if limit else cos
    now, ok, bad = datetime.now(timezone.utc), 0, 0
    for co in cos:
        try:
            q = await client.quote(co.symbol)
        except Exception as e:
            bad += 1
            say(f"SKIP {co.symbol}: {e}")
            continue
        await apply_quote(co, q, now)
        ok += 1
        say(f"OK   {co.symbol}: last {q['price']} prev {q['prev']} vol {q['volume']} trades {q['trades']}")
    return ok, bad


# ---- history backfill -----------------------------------------------------------------------
def candidates(symbol, stock_id):
    for p in range(1, 9):
        yield {"endpoint": "companyChartDataByStock", "period": p}
    for p in range(1, 9):
        yield {"endpoint": "chartData", "period": p}


def pick_plan(results):
    """results: [(plan, n_daily_bars)] -> best plan with at least 30 bars, else None."""
    good = [r for r in results if r[1] >= 30]
    return max(good, key=lambda r: r[1])[0] if good else None


async def ensure_plan(client, say=print, force=False):
    """Find which chart endpoint/period returns the longest daily history (the CSE does not document it)."""
    job = await get_job("chart_plan")
    meta = (job.meta if job else {}) or {}
    if not force and meta.get("plan"):
        return meta["plan"]
    checked = utc(meta.get("checked"))
    if not force and checked and datetime.now(timezone.utc) - checked < timedelta(hours=24):
        return None
    probe = None
    for sym in ("COMB.N0000", "JKH.N0000", "HNB.N0000", "ACL.N0000"):
        probe = await Company.find_one(Company.symbol == sym, Company.stock_id != None)  # noqa: E711
        if probe:
            break
    if not probe:
        return None
    results, errors = [], []
    for plan in candidates(probe.symbol, probe.stock_id):
        try:
            n = len(await client.history(plan, probe.symbol, probe.stock_id))
            results.append((plan, n))
            say(f"chart plan {plan}: {n} daily bars")
        except Exception as e:
            errors.append(f"{plan['endpoint']} p{plan['period']}: {str(e)[:120]}")
    best = pick_plan(results)
    await Job.get_motor_collection().update_one(
        {"name": "chart_plan"},
        {"$set": {"meta": {"plan": best, "checked": datetime.now(timezone.utc),
                           "results": [[p, n] for p, n in results], "errors": errors[:6]}}}, upsert=True)
    say(f"Chart plan: {best}" if best else "No chart endpoint returned usable history. Daily bars still accumulate.")
    return best


async def backfill(client, symbols=None, limit=0, force_plan=False, say=print):
    plan = await ensure_plan(client, say, force_plan)
    if not plan:
        return 0
    counts = {d["_id"]: d["n"] for d in await Price.aggregate([{"$group": {"_id": "$symbol", "n": {"$sum": 1}}}]).to_list()}
    now = datetime.now(timezone.utc)
    cos = await (Company.find({"symbol": {"$in": symbols}}) if symbols else Company.find_all()).to_list()
    todo = [c for c in cos if c.data_source == "cse" and c.stock_id and counts.get(c.symbol, 0) < MIN_BARS
            and (symbols or not c.hist_tried_at or now - utc(c.hist_tried_at) > timedelta(days=3))]
    todo = todo[:limit] if limit else todo
    done = 0
    for co in todo:
        try:
            bars = await client.history(plan, co.symbol, co.stock_id)
            have = {utc(p.date) for p in await Price.find(Price.symbol == co.symbol).to_list()}
            new = [b for b in bars if b["date"] not in have]  # never overwrite bars built from live quotes
            if new:
                await Price.insert_many([Price(symbol=co.symbol, **b) for b in new])
            done += 1
            say(f"HIST {co.symbol}: +{len(new)} bars ({len(bars)} returned)")
        except Exception as e:
            say(f"HIST SKIP {co.symbol}: {e}")
        co.hist_tried_at = now
        await co.save()
    return done
