"""Loads the CSE company list (symbols, names, sectors). Prices and statements come only from real CSE data."""
import csv
from pathlib import Path

from .models import Company, Price

CSV = Path(__file__).resolve().parent.parent / "data" / "companies.csv"


async def seed(force=False):
    if not force and await Company.count() > 0:
        return 0
    await Company.delete_all()
    await Price.delete_all()
    n = 0
    with open(CSV, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            await Company(symbol=row["symbol"], name=row["name"], sector=row["sector"],
                          stock_id=int(row["stock_id"]) if row.get("stock_id") else None).insert()
            n += 1
    return n


async def add_missing_companies():
    """Insert companies present in companies.csv but not yet in the database (existing rows untouched)."""
    have = {c.symbol: c for c in await Company.find_all().to_list()}
    n = 0
    with open(CSV, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sid = int(row["stock_id"]) if row.get("stock_id") else None
            co = have.get(row["symbol"])
            if co is None:
                await Company(symbol=row["symbol"], name=row["name"], sector=row["sector"], stock_id=sid).insert()
                n += 1
            elif sid and not co.stock_id:
                co.stock_id = sid
                await co.save()
    return n
