"""In-process scheduler: keeps data fresh on a hosted server with no manual steps.
 - Quotes: every weekday after the close (default 15:00 Sri Lanka time), plus catch-up after downtime/first start.
 - History: backfills companies that have fewer than 200 sessions (finds the working chart endpoint itself).
Safe with several API instances: each job takes a database lease first."""
import asyncio
import logging
from datetime import datetime, time, timedelta, timezone

from .core.config import settings
from .ingest import jobs, reports
from .ingest.cse import SLT, CSEClient

log = logging.getLogger("uvicorn.error")
TICK_SECONDS = 300
REPORT_BATCH = 30      # reports read per run; while more are waiting the next run follows within minutes


def quotes_due(now, last_run, last_attempt, hour=15, minute=0):
    """Pure decision function (unit-tested). now/last_* are tz-aware datetimes or None."""
    if last_attempt and now - last_attempt < timedelta(minutes=30):
        return False                      # back off after an attempt (failed or not)
    if last_run is None or now - last_run > timedelta(hours=26):
        return True                       # first start, or the server was down: catch up
    local = now.astimezone(SLT)
    if local.weekday() >= 5:
        return False
    cutoff = datetime.combine(local.date(), time(hour, minute), tzinfo=SLT)
    return local >= cutoff and last_run.astimezone(SLT) < cutoff


async def tick():
    now = datetime.now(timezone.utc)
    job = await jobs.get_job("quotes")
    last_run = jobs.utc(job.last_run) if job else None
    last_attempt = jobs.utc((job.meta or {}).get("last_attempt")) if job else None
    client = CSEClient()
    try:
        if quotes_due(now, last_run, last_attempt, settings.sync_hour, settings.sync_minute) and await jobs.acquire("quotes", 45):
            ok = bad = 0
            try:
                log.info("Scheduler: syncing quotes")
                ok, bad = await jobs.sync_quotes(client, say=lambda m: None)
                log.info("Scheduler: quotes done (%s ok, %s failed)", ok, bad)
            finally:
                await jobs.release("quotes", success=ok > 0 and ok >= bad, ok=ok, failed=bad)
        if await jobs.acquire("backfill", 180):
            n = 0
            try:
                n = await jobs.backfill(client, say=lambda m: None)
                if n:
                    log.info("Scheduler: history backfilled for %s companies", n)
            finally:
                await jobs.release("backfill", success=True, companies=n)
        for name, hours, mins, work in (("reports", 3, 120, lambda: reports.sync_reports(client, REPORT_BATCH, say=lambda m: None)),
                                        ("directors", 24 * 7, 60, lambda: reports.sync_directors(client, say=lambda m: None)),
                                        ("dividends", 20, 10, lambda: reports.sync_dividends(client, say=lambda m: None))):
            j = await jobs.get_job(name)
            last = jobs.utc(j.last_run) if j else None
            tried = jobs.utc((j.meta or {}).get("last_attempt")) if j else None
            backlog = bool(j and (j.meta or {}).get("backlog"))
            if name == "reports" and backlog:      # still reports left to read: carry on every few minutes, not every 3 hours
                hours, backoff = 0.1, 0.1
            else:
                backoff = 3
            if reports_due(now, last, tried, hours, backoff) and await jobs.acquire(name, mins):
                ok, meta = False, {}
                try:
                    res = await work()
                    ok = True
                    if name == "reports":
                        meta["backlog"] = bool(res and res[0] >= REPORT_BATCH)
                    log.info("Scheduler: %s done %s", name, res)
                except Exception as e:  # a changed CSE response must not stop the other jobs
                    log.warning("Scheduler: %s failed: %s", name, e)
                    await jobs.release(name, success=False, error=str(e)[:200])
                    continue
                finally:
                    if ok:
                        await jobs.release(name, success=True, error=None, **meta)
    finally:
        await client.aclose()


def reports_due(now, last_run, last_attempt, every_hours, backoff_hours=3):
    """Pure decision function: the report jobs run at most once per `every_hours`, retrying a failure after `backoff_hours`."""
    if last_attempt and now - last_attempt < timedelta(hours=backoff_hours):
        return False
    return last_run is None or now - last_run > timedelta(hours=every_hours)


async def loop():
    await asyncio.sleep(5)
    while True:
        try:
            await tick()
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Scheduler tick failed")
        await asyncio.sleep(TICK_SECONDS)
