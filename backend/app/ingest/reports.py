"""Loads real company data that the CSE publishes: directors, dividend announcements and the financial reports (PDF).

Endpoint names and response keys come from third-party notes on the CSE's unofficial API and have NOT been checked
against the live site from the build environment. Run `python -m app.ingest.run probe-reports` on your server to see
the raw responses; a shape that does not match raises ShapeError instead of guessing."""
import asyncio
import gzip
import io
import logging
import re
from datetime import date, datetime, timezone
from pathlib import Path

import httpx

logging.getLogger("pypdf").setLevel(logging.CRITICAL)

from ..analytics.reports import (
    PARSER_VERSION, already_done, dps_from_text, is_financial_report, match_company, name_on_first_pages, parse_directors, parse_dividends, parse_public, parse_shareholders, parse_statements, symbol_for, to_iso)
from ..analytics.ownership import listing_date, quarter_end, table_date
from ..models import Company, Financials, Governance, ReportLog, ShareSnapshot
from .cse import ShapeError

log = logging.getLogger("uvicorn.error")
CDN = "https://cdn.cse.lk/"
TEXT_CACHE = Path(__file__).resolve().parents[2] / "data" / "report_text"   # extracted report text, gzip
MAX_PAGES = 90


def pdf_text(data: bytes, max_pages=MAX_PAGES):
    from pypdf import PdfReader
    r = PdfReader(io.BytesIO(data))
    return "\n".join((pg.extract_text() or "") for pg in r.pages[:max_pages])


def items_of(raw, keys):
    """Listing rows from a response. `keys` are the response keys documented for the endpoint."""
    if isinstance(raw, list):
        return raw
    for k in keys:
        if isinstance(raw, dict) and isinstance(raw.get(k), list):
            return raw[k]
    raise ShapeError("Unexpected response, keys: " + str(sorted(raw) if isinstance(raw, dict) else type(raw)))


def merge_period(rows, period):
    out = [r for r in rows if r.get("end") != period["end"]] + [period]
    return sorted(out, key=lambda r: r["end"])


def merge_dividends(rows, new):
    """Add dividend records, one per (year, dps, record/ex date). Records read from announcements win over bare report mentions."""
    keyf = lambda d: (d.get("year"), round(d["dps"], 4), d.get("record_date") or d.get("ex_date"))
    have = {keyf(d) for d in rows}
    out = list(rows)
    for d in new:
        if keyf(d) in have:
            continue
        if d.get("record_date") is None and any(o.get("year") == d.get("year") and round(o["dps"], 4) == round(d["dps"], 4) for o in rows):
            continue
        out.append(d)
        have.add(keyf(d))
    return sorted(out, key=lambda d: (d.get("year") or 0, d.get("record_date") or d.get("ex_date") or ""))


async def _log(path, symbol, status, note=""):
    row = await ReportLog.find_one(ReportLog.path == path) or ReportLog(path=path, status=status)
    row.symbol, row.status, row.note, row.ver, row.at = symbol, status, note[:300], PARSER_VERSION, datetime.now(timezone.utc)
    await row.save()


async def apply_report(symbol, name, text, source_label, path=None, listed_ms=None):
    """Parse one report's text and store what passes the checks. Returns a short human summary (used by the CLI and the log)."""
    if not name_on_first_pages(text, name):
        return "skipped", "company name not found on the first pages"
    got, did = parse_statements(text), []
    fin = await Financials.find_one(Financials.symbol == symbol) or Financials(symbol=symbol, source="extracted")
    if got and got["issues"]:
        did.append("statements rejected (" + "; ".join(got["issues"]) + ")")
    elif got:
        key = "annual" if got["kind"] == "annual" else "quarterly"
        setattr(fin, key, merge_period(getattr(fin, key), got["period"]))
        did.append(f"{got['kind']} statements for {got['period']['end']}")
        for d in parse_dividends(text):
            fin.dividends = merge_dividends(fin.dividends, [{"year": int(got["period"]["end"][:4]), "dps": d["dps"], "kind": d["kind"]}])
    if got and not got["issues"]:
        fin.source, fin.updated_at = "extracted", datetime.now(timezone.utc)
        await fin.save()
    sh = parse_shareholders(text)
    if len(sh) >= 5:
        stmt_end = got["period"]["end"] if got and not got["issues"] else None
        snap, how = snapshot_date(listed_ms, path, text, stmt_end)
        if snap and await save_snapshot(symbol, sh, snap, path, how, update_latest=False, public=parse_public(text)):
            did.append(f"shareholder snapshot {snap}")
        g = await Governance.find_one(Governance.symbol == symbol) or Governance(symbol=symbol, source=source_label)
        as_of = snap or stmt_end
        if not g.shareholders or not g.as_of or (as_of and as_of >= str(g.as_of)[:10]):
            g.shareholders, g.source, g.as_of = sh, source_label, as_of or g.as_of
            g.updated_at = datetime.now(timezone.utc)
            await g.save()
            did.append(f"{len(sh)} largest shareholders")
    status = "ok" if any(not x.startswith("statements rejected") for x in did) else "rejected"
    return status, "; ".join(did) or "nothing recognised"


_LIST = {"at": 0.0, "days": 0, "rows": None}


async def list_reports(client, since_days=450, stock_ids=None, say=print):
    """Financial-report listing. Called with no filters the CSE returns only its 8 newest uploads, so ask for a date range
    (fromDate/toDate, YYYY-MM-DD). The full list (about 2,000 rows) is kept for 20 minutes so many callers share one request."""
    import time
    from datetime import timedelta
    if stock_ids is None and _LIST["rows"] is not None and _LIST["days"] >= since_days and time.time() - _LIST["at"] < 1200:
        return _LIST["rows"]
    today = datetime.now(timezone.utc).date()
    form = {"fromDate": (today - timedelta(days=since_days)).isoformat(), "toDate": today.isoformat()}
    if stock_ids:
        form["companyIds"] = ",".join(str(i) for i in stock_ids)
    keys = ("reqFinancialAnnouncemnets", "reqFinancialAnnouncements")
    try:
        rows = items_of(await client.post("getFinancialAnnouncement", **form), keys)
        say(f"filtered request {form}: {len(rows)} rows")
        if rows:
            if stock_ids is None:
                _LIST.update(at=time.time(), days=since_days, rows=rows)
            return rows
    except Exception as e:
        say(f"filtered request failed ({type(e).__name__}: {str(e)[:100]}), using the unfiltered list")
    return items_of(await client.post("getFinancialAnnouncement"), keys)


def order_reports(rows):
    """Newest first, but every company's newest report before anyone's second one: each company gets its latest
    statements early, and older history fills in afterwards."""
    rank, out = {}, []
    for r in sorted(rows, key=lambda r: r.get("manualDate") or 0, reverse=True):
        k = str(r.get("symbol") or r.get("name") or "")
        rank[k] = rank.get(k, -1) + 1
        out.append((rank[k], -(r.get("manualDate") or 0), r))
    out.sort(key=lambda t: (t[0], t[1]))
    return [t[2] for t in out]


async def sync_reports(client, limit=25, say=print, http=None, symbols=None, since_days=450, debug_dir=None, retry=False, stats=None):
    """Download new financial-report PDFs listed by the CSE and store what can be read reliably."""
    stats = stats if stats is not None else {}
    allc = await Company.find_all().to_list()
    rows = await list_reports(client, since_days, None, say)
    cos = [(c.symbol, c.name) for c in allc if not symbols or c.symbol in symbols]
    names = dict(cos)
    done = {r.path async for r in ReportLog.find_all() if already_done(r.status, r.ver, retry)}
    kinds = {}
    for r in rows:
        k = str(r.get("fileText") or "?")[:60]
        kinds[k] = kinds.get(k, 0) + 1
    say(f"{len(rows)} listed documents; types: " + ", ".join(f"{k} x{v}" for k, v in sorted(kinds.items(), key=lambda kv: -kv[1])[:8]))
    fin_rows = [r for r in rows if r.get("path") and is_financial_report(r.get("fileText"))]
    mine = [r for r in fin_rows if symbol_for(r.get("symbol"), r.get("name"), cos)]
    pending = [r for r in order_reports(mine) if r["path"] not in done and r["path"].lower().endswith(".pdf")]
    stats.update(listed=len(rows), financial=len(fin_rows), for_these_companies=len(mine), pending=len(pending))
    say(f"{len(fin_rows)} look like financial reports; {len(mine)} for the selected companies; {len(pending)} not processed yet")
    own = http is None
    http = http or httpx.AsyncClient(timeout=60, headers={"User-Agent": client.http.headers.get("User-Agent", "")}, follow_redirects=True)
    n = ok = 0
    try:
        for r in pending:
            path = r["path"]
            sym = symbol_for(r.get("symbol"), r.get("name"), cos)
            if n >= limit:
                break
            n += 1
            text = None
            try:
                resp = await http.get(CDN + path.lstrip("/"))
                resp.raise_for_status()
                text = await asyncio.to_thread(pdf_text, resp.content)
                status, note = await apply_report(sym, names[sym], text, "company report on the CSE website", path, r.get("manualDate"))
            except Exception as e:  # one bad file must not stop the run
                status, note = "skipped", f"{type(e).__name__}: {str(e)[:120]}"
            await _log(path, sym, status, note)
            if debug_dir and status != "ok" and text is not None:
                import os
                os.makedirs(debug_dir, exist_ok=True)
                with open(os.path.join(debug_dir, f"{sym}_{path.split('/')[-1]}.txt"), "w", encoding="utf-8") as fh:
                    fh.write(f"# {sym} {r.get('fileText')} -> {status}: {note}\n{text[:150000]}")
            ok += status == "ok"
            say(f"{sym}: {status} ({note})")
            await asyncio.sleep(0.5)
    finally:
        if own:
            await http.aclose()
    return n, ok


def snapshot_date(listed_ms, path, text, stmt_end=None):
    """Date a shareholder list is "as at": the report period from the CSE listing, else the date printed next to the
    table, else the statements' period end. -> (iso date, how) or (None, None)."""
    listed, printed = listing_date(listed_ms, path), table_date(text)
    if listed and date.fromisoformat(listed) == quarter_end(date.fromisoformat(listed)):
        return listed, "listing"
    if printed:
        return printed, "text"
    if listed:   # a listing date that is not a quarter end: the quarter the report covers
        return quarter_end(date.fromisoformat(listed)).isoformat(), "listing"
    return (stmt_end, "statements") if stmt_end else (None, None)


async def save_snapshot(symbol, holders, as_of, path=None, how="listing", update_latest=True, public=None):
    """Store one company's largest holders for one date (a longer list for the same date wins). With update_latest the
    Info tab's current list (Governance) follows the newest snapshot. -> True when stored."""
    if len(holders) < 5 or not as_of:
        return False
    snap = await ShareSnapshot.find_one(ShareSnapshot.symbol == symbol, ShareSnapshot.as_of == as_of)
    if snap and len(snap.holders) > len(holders):
        return False
    snap = snap or ShareSnapshot(symbol=symbol, as_of=as_of)
    snap.holders, snap.path, snap.date_source, snap.updated_at = holders, path, how, datetime.now(timezone.utc)
    snap.public_pct, snap.public_holders = (public or {}).get("public_pct"), (public or {}).get("public_holders")
    await snap.save()
    if update_latest:
        g = await Governance.find_one(Governance.symbol == symbol) or Governance(symbol=symbol, source="company report on the CSE website")
        cur = str(g.as_of or "")[:10]
        if not g.shareholders or not re.match(r"\d{4}-\d{2}-\d{2}", cur) or as_of >= cur:
            g.shareholders, g.as_of, g.updated_at = holders, as_of, datetime.now(timezone.utc)
            g.source = "company report on the CSE website"
            await g.save()
    return True


def _cache_file(path):
    return TEXT_CACHE / (re.sub(r"[^\w.-]", "_", path) + ".txt.gz")


async def report_text(http, path):
    """Text of one CSE report: from the local cache, else downloaded once and cached."""
    f = _cache_file(path)
    if f.exists():
        return gzip.decompress(f.read_bytes()).decode("utf-8")
    resp = await http.get(CDN + path.lstrip("/"))
    resp.raise_for_status()
    text = await asyncio.to_thread(pdf_text, resp.content)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(gzip.compress(text.encode("utf-8")))
    return text


async def backfill_snapshots(client, since_days=1100, limit=0, symbols=None, annual=False, say=print, workers=3):
    """Read the largest-shareholders table from past quarterly reports so every company gets one snapshot per quarter.
    Reports already turned into a snapshot are skipped; text is cached, so a rerun downloads nothing it has seen."""
    allc = await Company.find_all().to_list()
    cos = [(c.symbol, c.name) for c in allc if not symbols or c.symbol in symbols]
    rows = await list_reports(client, since_days, None, say)
    rows = [r for r in rows if str(r.get("path") or "").lower().endswith(".pdf") and is_financial_report(r.get("fileText"))
            and (annual or "interim" in str(r.get("fileText")).lower())]
    have = set(await ShareSnapshot.get_motor_collection().distinct("path"))
    todo = []
    for r in order_reports(rows):
        sym = symbol_for(r.get("symbol"), r.get("name"), cos)
        if sym and r["path"] not in have:
            todo.append((r, sym))
    todo = todo[:limit] if limit else todo
    stats = {"reports": len(todo), "read": 0, "saved": 0, "no_table": 0, "no_date": 0, "failed": 0}
    say(f"{len(rows)} reports listed over {since_days} days; {len(todo)} to read")
    sem = asyncio.Semaphore(workers)
    http = httpx.AsyncClient(timeout=90, headers={"User-Agent": client.http.headers.get("User-Agent", "")}, follow_redirects=True)

    async def one(r, sym):
        async with sem:
            try:
                text = await report_text(http, r["path"])
            except Exception:  # one bad file must not stop the run
                stats["failed"] += 1
                return
            stats["read"] += 1
            sh = parse_shareholders(text)
            if len(sh) < 5:
                stats["no_table"] += 1
                return
            d, how = snapshot_date(r.get("manualDate"), r["path"], text)
            if not d:
                stats["no_date"] += 1
                return
            ok = await save_snapshot(sym, sh, d, r["path"], how, public=parse_public(text))   # await first: += across an await loses counts
            stats["saved"] += ok
            await asyncio.sleep(0.2)

    try:
        for i in range(0, len(todo), 30):
            await asyncio.gather(*(one(r, s) for r, s in todo[i:i + 30]))
            say(f"{min(i + 30, len(todo))}/{len(todo)} reports read: {stats}")
    finally:
        await http.aclose()
    return stats


async def sync_directors(client, symbols=None, say=print):
    """Board of directors from the CSE company profile, for every company (or the given symbols)."""
    cos = await Company.find_all().to_list()
    n = ok = 0
    for c in cos:
        if symbols and c.symbol not in symbols:
            continue
        n += 1
        try:
            dirs = parse_directors(await client.post_params("companyProfile", symbol=c.symbol))
        except Exception as e:
            say(f"{c.symbol}: failed ({type(e).__name__}: {str(e)[:100]})")
            continue
        if not dirs:
            continue
        g = await Governance.find_one(Governance.symbol == c.symbol) or Governance(symbol=c.symbol, source="CSE company profile")
        g.directors, g.updated_at = dirs, datetime.now(timezone.utc)
        await g.save()
        ok += 1
    return n, ok


async def sync_dividends(client, say=print):
    """Dividend announcements (cash dividends) from the CSE's approved announcements. The feed carries only the
    most recent announcements and names the company but leaves 'symbol' empty, so rows are matched by name."""
    rows = items_of(await client.post("approvedAnnouncement"), ("approvedAnnouncements",))
    cos = [(c.symbol, c.name) for c in await Company.find_all().to_list()]
    by = {}
    for r in rows:
        cat = str(r.get("announcementCategory") or "").upper()
        if "DIVIDEND" not in cat:
            continue
        sym = symbol_for(r.get("symbol"), r.get("company"), cos)
        rec = to_iso(r.get("recordDate")) or to_iso(r.get("xd")) or to_iso(r.get("paymentDate"))
        dps = dps_from_text(" ".join(str(r.get(k) or "") for k in ("allotment", "type", "remarks", "announcementCategory")))
        if sym and rec and dps:
            by.setdefault(sym, []).append({"year": int(rec[:4]), "dps": dps, "record_date": rec, "kind": cat.lower()})
    n = 0
    for sym, recs in by.items():
        fin = await Financials.find_one(Financials.symbol == sym) or Financials(symbol=sym, source="extracted")
        fin.dividends, fin.updated_at = merge_dividends(fin.dividends, recs), datetime.now(timezone.utc)
        await fin.save()
        n += 1
    say(f"{len(rows)} announcements read, {sum(1 for r in rows if 'DIVIDEND' in str(r.get('announcementCategory') or '').upper())} dividend ones; "
        f"dividend records stored for {n} companies")
    return n
