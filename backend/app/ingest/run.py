"""CLI (run from backend/). The hosted app does all of this automatically; use the CLI to inspect or force runs.
  probe SYMBOL [--endpoint E]     show a raw CSE response
  quotes [--symbols A,B] [--limit N]
  backfill [--symbols A,B] [--limit N] [--force-plan]   find the history endpoint and load daily history
  sync                             quotes + backfill
  discover [--add]                 list/add securities the CSE reports that you lack
  probe-reports                    show raw CSE responses for reports, dividends and directors
  parse-pdf SRC [--symbol S --save]  read one report PDF (URL or file) and show what would be stored
  sync-reports [--symbols A,B] [--days N]|sync-directors|sync-dividends  fetch real data from the CSE now (the server also does this on a schedule)
  import-financials FILE.json      load real statements (format in README)
  backfill-shareholders [--days N] [--limit N] [--symbols A,B] [--annual]  read past quarterly reports' largest-shareholder tables"""
import argparse
import asyncio
import json
from pathlib import Path
from datetime import datetime, timezone

from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient

from ..core.config import settings
from ..analytics.governance import clean_record
from ..models import ALL_MODELS, Company, Financials, Governance
from . import jobs, reports
from .cse import CSEClient


async def _init():
    await init_beanie(database=AsyncIOMotorClient(settings.mongo_uri)[settings.db_name], document_models=ALL_MODELS)


async def probe(symbol, endpoint):
    c = CSEClient(delay=0)
    try:
        print(json.dumps(await c.post(endpoint, symbol=symbol), indent=1)[:4000])
    finally:
        await c.aclose()


async def discover(add):
    await _init()
    client = CSEClient()
    try:
        raw = await client.post("tradeSummary")
        items = raw.get("reqTradeSummery", []) if isinstance(raw, dict) else raw
        seen = {i["symbol"] for i in items if isinstance(i, dict) and i.get("symbol")}
        have = {c.symbol for c in await Company.find_all().to_list()}
        missing = sorted(seen - have)
        print(f"{len(seen)} symbols traded recently, {len(missing)} not in the database: {', '.join(missing) or 'none'}")
        if add:
            for s in missing:
                info = (await client.quote_raw(s)).get("reqSymbolInfo") or {}
                name = (info.get("name") or s).title().replace(" Plc", " PLC")
                await Company(symbol=s, name=name, sector="Unclassified", stock_id=info.get("id")).insert()
                print(f"ADDED {s}: {name} (sector Unclassified: set it in data/companies.csv)")
    finally:
        await client.aclose()


async def import_financials(path):
    await _init()
    data = json.load(open(path, encoding="utf-8"))
    symbol = data["symbol"]
    if not await Company.find_one(Company.symbol == symbol):
        raise SystemExit(f"Unknown symbol {symbol}")
    fin = await Financials.find_one(Financials.symbol == symbol) or Financials(symbol=symbol)
    fin.source = data.get("source", "manual")
    fin.annual, fin.quarterly, fin.dividends = data.get("annual", []), data.get("quarterly", []), data.get("dividends", [])
    await fin.save()
    print(f"Imported {len(fin.annual)} annual / {len(fin.quarterly)} quarterly periods for {symbol}")


async def import_governance(path):
    """Load directors and top shareholders from a JSON file (one record or a list) or a folder of such files."""
    import os
    await _init()
    files = [os.path.join(path, f) for f in sorted(os.listdir(path)) if f.endswith(".json")] if os.path.isdir(path) else [path]
    ok = bad = 0
    for fp in files:
        data = json.load(open(fp, encoding="utf-8"))
        for rec in data if isinstance(data, list) else [data]:
            try:
                r = clean_record(rec)
                if not await Company.find_one(Company.symbol == r["symbol"]):
                    raise ValueError(f"unknown symbol {r['symbol']}")
            except ValueError as e:
                print(f"skipped ({fp}): {e}"); bad += 1; continue
            g = await Governance.find_one(Governance.symbol == r["symbol"]) or Governance(symbol=r["symbol"])
            g.source, g.as_of, g.directors, g.shareholders = r["source"], r["as_of"], r["directors"], r["shareholders"]
            g.updated_at = datetime.now(timezone.utc)
            await g.save(); ok += 1
    print(f"Imported governance for {ok} companies, skipped {bad}")


async def probe_reports():
    c = CSEClient(delay=0)
    try:
        for ep in ("getFinancialAnnouncement", "approvedAnnouncement"):
            print("==", ep)
            print(json.dumps(await c.post(ep), indent=1)[:2500])
        rows = await reports.list_reports(c)
        print("== getFinancialAnnouncement with a date range:", len(rows), "rows")
        print(json.dumps(rows[:2], indent=1)[:1200])
        print("== companyProfile?symbol=AEL.N0000")
        print(json.dumps(await c.post_params("companyProfile", symbol="AEL.N0000"), indent=1)[:2500])
    finally:
        await c.aclose()


async def parse_pdf(src, symbol, save):
    """Dry run on one report (a URL or a local file): shows what would be stored, so you can check it against the PDF."""
    import httpx
    from ..analytics.reports import parse_dividends, parse_shareholders, parse_statements
    data = httpx.get(src, follow_redirects=True, timeout=60).content if src.startswith("http") else open(src, "rb").read()
    text = reports.pdf_text(data)
    got = parse_statements(text)
    print(json.dumps({"statements": got, "shareholders": parse_shareholders(text)[:10], "dividends": parse_dividends(text)}, indent=1, default=str))
    if save:
        await _init()
        co = await Company.find_one(Company.symbol == symbol)
        if not co:
            raise SystemExit("Unknown symbol")
        print(await reports.apply_report(symbol, co.name, text, "company report on the CSE website"))


async def sync_cmd(what, limit, symbols=None, days=450, debug=False, retry=False):
    await _init()
    client = CSEClient()
    try:
        if what == "reports":
            print("reports looked at / stored:", await reports.sync_reports(client, limit, symbols=symbols, since_days=days, retry=retry,
                                                                  debug_dir=str(Path(__file__).resolve().parents[2] / "debug_reports") if debug else None))
        elif what == "directors":
            print("companies looked at / stored:", await reports.sync_directors(client))
        else:
            await reports.sync_dividends(client)
    finally:
        await client.aclose()


async def backfill_shareholders(days, limit, symbols, annual):
    await _init()
    client = CSEClient()
    try:
        print("done:", await reports.backfill_snapshots(client, days, limit, symbols, annual))
    finally:
        await client.aclose()


async def main(a):
    await _init()
    client = CSEClient()
    syms = [x for x in getattr(a, "symbols", "").split(",") if x]
    try:
        if a.cmd in ("quotes", "sync"):
            ok, bad = await jobs.sync_quotes(client, syms, a.limit)
            print(f"Quotes: {ok} synced, {bad} skipped")
        if a.cmd in ("backfill", "sync"):
            print(f"History: {await jobs.backfill(client, syms, a.limit, getattr(a, 'force_plan', False))} companies")
    finally:
        await client.aclose()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    pr = sub.add_parser("probe"); pr.add_argument("symbol"); pr.add_argument("--endpoint", default="companyInfoSummery")
    sub.add_parser("discover").add_argument("--add", action="store_true")
    sub.add_parser("import-financials").add_argument("path")
    sub.add_parser("probe-reports")
    sp = sub.add_parser("parse-pdf"); sp.add_argument("src"); sp.add_argument("--symbol"); sp.add_argument("--save", action="store_true")
    for nm in ("sync-reports", "sync-directors", "sync-dividends"):
        sc = sub.add_parser(nm); sc.add_argument("--limit", type=int, default=25)
        sc.add_argument("--symbols", default=""); sc.add_argument("--days", type=int, default=450); sc.add_argument("--debug", action="store_true"); sc.add_argument("--retry", action="store_true")
    sub.add_parser("import-governance").add_argument("path")
    bs = sub.add_parser("backfill-shareholders"); bs.add_argument("--days", type=int, default=1100); bs.add_argument("--limit", type=int, default=0)
    bs.add_argument("--symbols", default=""); bs.add_argument("--annual", action="store_true")
    for name in ("quotes", "backfill", "sync"):
        s = sub.add_parser(name); s.add_argument("--symbols", default=""); s.add_argument("--limit", type=int, default=0)
        if name != "quotes":
            s.add_argument("--force-plan", action="store_true")
    a = p.parse_args()
    if a.cmd == "probe":
        asyncio.run(probe(a.symbol, a.endpoint))
    elif a.cmd == "discover":
        asyncio.run(discover(a.add))
    elif a.cmd == "probe-reports":
        asyncio.run(probe_reports())
    elif a.cmd == "parse-pdf":
        asyncio.run(parse_pdf(a.src, a.symbol, a.save))
    elif a.cmd.startswith("sync-"):
        asyncio.run(sync_cmd(a.cmd[5:], a.limit, [x for x in a.symbols.split(",") if x] or None, a.days, a.debug, a.retry))
    elif a.cmd == "import-financials":
        asyncio.run(import_financials(a.path))
    elif a.cmd == "backfill-shareholders":
        asyncio.run(backfill_shareholders(a.days, a.limit, [x for x in a.symbols.split(",") if x] or None, a.annual))
    elif a.cmd == "import-governance":
        asyncio.run(import_governance(a.path))
    else:
        asyncio.run(main(a))
