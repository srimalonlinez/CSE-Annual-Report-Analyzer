import csv
from pathlib import Path

ROWS = list(csv.DictReader(open(Path(__file__).resolve().parent.parent / "data" / "companies.csv", encoding="utf-8")))


def test_no_duplicates_and_complete_rows():
    syms = [r["symbol"] for r in ROWS]
    assert len(syms) == len(set(syms)) >= 318
    assert all(r["name"] and r["sector"] for r in ROWS)


def test_known_listings_present():
    syms = {r["symbol"] for r in ROWS}
    assert {"CSLK.N0000", "CBNK.N0000", "PKME.N0000", "COMB.X0000", "ACL.N0000"} <= syms
