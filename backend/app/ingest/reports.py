"""Loads real company data that the CSE publishes: directors, dividend announcements and the financial reports (PDF).

Endpoint names and response keys come from third-party notes on the CSE's unofficial API and have NOT been checked
against the live site from the build environment. Run `python -m app.ingest.run probe-reports` on your server to see
the raw responses; a shape that does not match raises ShapeError instead of guessing."""
import asyncio
import io
import logging
import re
from datetime import datetime, timezone

import httpx

from ..analytics.reports import (dps_from_text, match_company, name_on_first_pages, parse_directors, parse_dividends,
                                 parse_shareholders, parse_statements)
from ..models import Company, Financials, Governance, ReportLog
from .cse import ShapeError

log = logging.getLogger("uvicorn.error")
CDN = "https://cdn.cse.lk/"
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
    row.symbol, row.status, row.note, row.at = symbol, status, note[:300], datetime.now(timezone.utc)
    await row.save()


async def apply_report(symbol, name, text, source_label, path=None):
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
        g = await Governance.find_one(Governance.symbol == symbol) or Governance(symbol=symbol, source=source_label)
        as_of = got["period"]["end"] if got and not got["issues"] else None
        if not g.shareholders or not g.as_of or (as_of and as_of >= str(g.as_of)[:10]):
            g.shareholders, g.source, g.as_of = sh, source_label, as_of or g.as_of
            g.updated_at = datetime.now(timezone.utc)
            await g.save()
            did.append(f"{len(sh)} largest shareholders")
    status = "ok" if any(not x.startswith("statements rejected") for x in did) else "rejected"
    return status, "; ".join(did) or "nothing recognised"


async def sync_reports(client, limit=25, say=print, http=None):
    """Download new financial-report PDFs listed by the CSE and store what can be read reliably."""
    raw = await client.post("getFinancialAnnouncement")
    rows = items_of(raw, ("reqFinancialAnnouncemnets", "reqFinancialAnnouncements"))
    cos = [(c.symbol, c.name) for c in await Company.find_all().to_list()]
    names = dict(cos)
    done = {r.path async for r in ReportLog.find_all()}
    rows = sorted((r for r in rows if r.get("path")), key=lambda r: str(r.get("uploadedDate") or r.get("manualDate") or ""), reverse=True)
    own = http is None
    http = http or httpx.AsyncClient(timeout=60, headers={"User-Agent": client.http.headers.get("User-Agent", "")}, follow_redirects=True)
    n = ok = 0
    try:
        for r in rows:
            path = r["path"]
            if path in done or not path.lower().endswith(".pdf"):
                continue
            sym = match_company(f"{r.get('fileText') or ''} {path}", cos)
            if not sym:
                continue
            if n >= limit:
                break
            n += 1
            try:
                resp = await http.get(CDN + path.lstrip("/"))
                resp.raise_for_status()
                text = await asyncio.to_thread(pdf_text, resp.content)
                status, note = await apply_report(sym, names[sym], text, "company report on the CSE website", path)
            except Exception as e:  # one bad file must not stop the run
                status, note = "skipped", f"{type(e).__name__}: {str(e)[:120]}"
            await _log(path, sym, status, note)
            ok += status == "ok"
            say(f"{sym}: {status} ({note})")
            await asyncio.sleep(1)
    finally:
        if own:
            await http.aclose()
    return n, ok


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
    """Dividend announcements (cash dividends) from the CSE's approved announcements."""
    rows = items_of(await client.post("approvedAnnouncement"), ("approvedAnnouncements",))
    by = {}
    for r in rows:
        cat = str(r.get("announcementCategory") or "").upper()
        sym, rec = r.get("symbol"), str(r.get("recordDate") or "")[:10]
        if "DIVIDEND" not in cat or not sym or not re.match(r"\d{4}-\d{2}-\d{2}", rec):
            continue
        dps = dps_from_text(" ".join(str(r.get(k) or "") for k in ("allotment", "type", "announcementCategory")))
        if dps:
            by.setdefault(sym, []).append({"year": int(rec[:4]), "dps": dps, "record_date": rec, "kind": cat.lower()})
    n = 0
    for sym, recs in by.items():
        if not await Company.find_one(Company.symbol == sym):
            continue
        fin = await Financials.find_one(Financials.symbol == sym) or Financials(symbol=sym, source="extracted")
        fin.dividends, fin.updated_at = merge_dividends(fin.dividends, recs), datetime.now(timezone.utc)
        await fin.save()
        n += 1
    say(f"Dividend records stored for {n} companies")
    return n
