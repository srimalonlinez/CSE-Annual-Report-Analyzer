import pytest

from app.analytics.reports import (check_period, detect_period, dps_from_text, match_company, name_on_first_pages, parse_directors,
                                   parse_dividends, parse_shareholders, parse_statements, to_number, unit_factor)

# A condensed layout like the interim statements on the CSE site (figures are invented for the test, not a real company).
ANNUAL = """EXAMPLE CABLES PLC
Statement of Profit or Loss and Other Comprehensive Income
For the year ended 31 March 2026
Rs. '000   Note   2026   2025
Revenue   4   5,000,000   4,200,000
Cost of sales   (3,600,000)   (3,100,000)
Gross profit   1,400,000   1,100,000
Finance costs   (120,000)   (150,000)
Profit before tax   450,000   300,000
Income tax expense   (90,000)   (60,000)
Profit for the year   360,000   240,000
Basic earnings per share (Rs.)   0.77   0.51
Statement of Financial Position
Total current assets   1,900,000   1,600,000
Total assets   4,000,000   3,500,000
Total equity   1,700,000   1,400,000
Interest bearing loans and borrowings   900,000   1,000,000
Total current liabilities   1,100,000   1,300,000
Total liabilities   2,300,000   2,100,000
Net cash generated from operating activities   520,000   400,000
Purchase of property, plant and equipment   (210,000)   (180,000)
Net cash used in investing activities   (200,000)   (170,000)
Net cash used in financing activities   (250,000)   (180,000)
Cash and cash equivalents at the end of the year   180,000   110,000
"""


def test_numbers_and_units():
    assert to_number("(1,234.5)") == -1234.5 and to_number("1,000") == 1000 and to_number("x") is None
    assert unit_factor("Rs. '000 figures") == 1e3 and unit_factor("Rs. Mn") == 1e6 and unit_factor("plain rupees") == 1.0


def test_detect_period_forms():
    assert detect_period("For the year ended 31 March 2026") == ("2026-03-31", "annual")
    assert detect_period("for the three months ended 30th June 2025") == ("2025-06-30", "quarterly")
    assert detect_period("Quarter ended 31.12.2025") == ("2025-12-31", "quarterly")
    assert detect_period("for the nine months ended 31 December 2025") == (None, None)  # cumulative: not a single quarter


def test_parse_annual_statements():
    r = parse_statements(ANNUAL)
    p = r["period"]
    assert r["kind"] == "annual" and r["issues"] == [] and p["label"] == "FY26" and p["end"] == "2026-03-31"
    assert p["revenue"] == 5e9 and p["net_income"] == 3.6e8 and p["pbt"] == 4.5e8 and p["total_assets"] == 4e9
    assert p["equity"] == 1.7e9 and p["debt"] == 9e8 and p["cash"] == 1.8e8 and p["cfo"] == 5.2e8
    assert p["capex"] == 2.1e8 and p["cff"] == -2.5e8 and p["eps"] == 0.77 and p["cogs"] == 3.6e9   # costs are stored positive (README format; the UI negates them)
    assert p["tax"] == 9e7 and p["finance_cost"] == 1.2e8


def test_bad_extraction_is_flagged():
    bad = ANNUAL.replace("Total equity   1,700,000", "Total equity   100,000")
    assert "balance sheet does not balance" in parse_statements(bad)["issues"]
    assert "no revenue found" in check_period({"total_assets": 10.0})
    assert parse_statements("no dates here at all") is None


def test_shareholders_table():
    txt = """Annual report
TWENTY LARGEST SHAREHOLDERS
1 ACL CABLES PLC 240,039,966 51.00
2 MR PAWAN TEJWANI 92,199,983 19.59
3 S.R. RANJANAN 28,200,000 5.98 %
random line 12 not a row
"""
    r = parse_shareholders(txt)
    assert [x["name"] for x in r] == ["ACL CABLES PLC", "MR PAWAN TEJWANI", "S.R. RANJANAN"] and r[2]["pct"] == 5.98
    assert parse_shareholders("nothing") == []


def test_dividend_mentions_and_announcement_text():
    t = "The Board declared a first and final dividend of Rs. 0.25 per share and an interim dividend of Rs 1.50 per share."
    r = parse_dividends(t)
    assert {(x["dps"], x["kind"]) for x in r} == {(0.25, "first and final"), (1.5, "interim")}
    assert dps_from_text("Cash dividend Rs. 0.25 per share") == 0.25 and dps_from_text("rights issue 1 for 5") is None


def test_company_matching():
    cos = [("CSLK.N0000", "Cable Solutions PLC"), ("ACL.N0000", "ACL Cables PLC"), ("CS.N0000", "Cable Solutions Holdings PLC")]
    assert match_company("CABLE SOLUTIONS PLC - Interim Financial Statements", cos) == "CSLK.N0000"
    assert match_company("cable solutions holdings plc annual report", cos) == "CS.N0000"
    assert match_company("Unknown Corp", cos) is None
    assert name_on_first_pages("CABLE SOLUTIONS PLC\nInterim", "Cable Solutions PLC")


def test_directors_from_company_profile():
    raw = {"infoCompanyDirector": [{"firstName": "Hiran", "lastName": "Madanayake", "description": "Chairman - Non-Executive Director"},
                                   {"firstName": "A", "lastName": "B", "description": "<p>Independent Non-Executive Director</p>"},
                                   {"firstName": "C", "lastName": "D", "description": "Managing Director"},
                                   {"firstName": "", "lastName": "", "description": "x"}]}
    d = parse_directors(raw)
    assert [x["name"] for x in d] == ["Hiran Madanayake", "A B", "C D"]
    assert d[0]["role"] == "Chairman" and d[0]["type"] == "Non-Executive" and d[1]["type"] == "Independent Non-Executive"
    assert d[2]["type"] == "Executive" and d[2]["role"] == "Managing Director"


def test_merge_helpers_and_due():
    from datetime import datetime, timedelta, timezone

    from app.ingest.reports import items_of, merge_dividends, merge_period
    from app.scheduler import reports_due
    from app.ingest.cse import ShapeError
    rows = merge_period([{"end": "2025-03-31", "revenue": 1}], {"end": "2025-03-31", "revenue": 2})
    assert rows == [{"end": "2025-03-31", "revenue": 2}]
    d = merge_dividends([{"year": 2025, "dps": 0.25}], [{"year": 2025, "dps": 0.25, "record_date": "2025-09-04"}, {"year": 2025, "dps": 0.25}])
    assert len(d) == 2 and d[1]["record_date"] == "2025-09-04"      # dated record kept, bare repeat dropped
    assert len(merge_dividends(d, [{"year": 2025, "dps": 0.25, "record_date": "2025-09-04"}])) == 2
    assert items_of({"reqFinancialAnnouncemnets": [1]}, ("reqFinancialAnnouncemnets",)) == [1]
    with pytest.raises(ShapeError):
        items_of({"other": 1}, ("reqFinancialAnnouncemnets",))
    now = datetime(2026, 12, 21, tzinfo=timezone.utc)
    assert reports_due(now, None, None, 20) and not reports_due(now, now - timedelta(hours=5), None, 20)
    assert not reports_due(now, None, now - timedelta(hours=1), 20) and reports_due(now, now - timedelta(hours=21), None, 20)


# ---- real CSE response shapes (copied from `probe-reports` output) ----
def test_directors_real_shape():
    from app.analytics.reports import parse_directors
    raw = {"infoCompanyDirector": [
        {"directorId": 5032, "firstName": "S.H.S. (Executive Director/Director - Business Development)", "lastName": "Mendis", "description": None},
        {"directorId": 5751, "firstName": "S.D. (Non-Executive Director)", "lastName": "Perera", "description": None},
        {"directorId": 15140, "firstName": "R. P. (Independent Non-Executive Director)", "lastName": "Pathirana", "description": None},
        {"directorId": 16115, "firstName": "C.V. (Senior Independent Non Executive Director)", "lastName": "Kulatilaka", "description": None}]}
    d = parse_directors(raw)
    assert [x["name"] for x in d] == ["S.H.S. Mendis", "S.D. Perera", "R. P. Pathirana", "C.V. Kulatilaka"]
    assert d[0]["type"] == "Executive" and d[0]["role"] == "Director - Business Development"
    assert d[1]["type"] == "Non-Executive"
    assert d[2]["type"] == d[3]["type"] == "Independent Non-Executive"


def test_listing_row_matching_and_filter():
    from app.analytics.reports import is_financial_report, symbol_for
    cos = [("AAF.N0000", "ASIA ASSET FINANCE PLC"), ("CBCF.N0000", "CBC FINANCE PLC"), ("AAF.X0000", "ASIA ASSET FINANCE PLC")]
    assert symbol_for("AAF", "ASIA ASSET FINANCE PLC", cos) == "AAF.N0000"
    assert symbol_for(None, "CBC FINANCE PLC", cos) == "CBCF.N0000"
    assert symbol_for("ZZZ", "UNKNOWN LTD", cos) is None
    for t in ("Trust Deed", "Prospectus", "Articles of Association"):
        assert not is_financial_report(t)
    assert is_financial_report("Interim Financial Statements - 30 September 2026")
    assert is_financial_report("Annual Report 2025/26")


def test_to_iso_formats():
    from app.analytics.reports import to_iso
    assert to_iso("24 Dec 2026") == "2026-12-24"
    assert to_iso("2026-03-05T00:00:00") == "2026-03-05"
    assert to_iso(1798114339000) == "2026-12-24"
    assert to_iso(None) is None and to_iso("") is None


def test_list_reports_uses_date_range_and_falls_back():
    import asyncio
    from app.ingest.reports import list_reports

    class Ok:
        calls = []
        async def post(self, path, **form):
            self.calls.append(form)
            return {"reqFinancialAnnouncemnets": [{"path": "a.pdf"}]} if form else {"reqFinancialAnnouncemnets": []}

    c = Ok()
    rows = asyncio.run(list_reports(c, since_days=30, stock_ids=[1141, 642], say=lambda m: None))
    f = c.calls[0]
    assert rows == [{"path": "a.pdf"}] and f["companyIds"] == "1141,642" and f["fromDate"] < f["toDate"] and len(f["toDate"]) == 10

    class Bad:
        n = 0
        async def post(self, path, **form):
            self.n += 1
            if form:
                raise RuntimeError("400")
            return {"reqFinancialAnnouncemnets": [{"path": "b.pdf"}]}

    assert asyncio.run(list_reports(Bad(), say=lambda m: None)) == [{"path": "b.pdf"}]


def test_failed_reports_retry_only_after_parser_improves():
    from app.analytics.reports import PARSER_VERSION, already_done
    assert already_done("ok", 0)
    assert not already_done("rejected", PARSER_VERSION - 1)      # an older parser failed: try again automatically
    assert already_done("rejected", PARSER_VERSION)              # current parser already failed on it: leave it
    assert not already_done("skipped", PARSER_VERSION, retry=True)


def test_every_company_gets_its_newest_report_first():
    from app.ingest.reports import order_reports
    rows = [{"symbol": "A", "path": "a_new", "manualDate": 300}, {"symbol": "A", "path": "a_old", "manualDate": 100},
            {"symbol": "B", "path": "b_new", "manualDate": 200}, {"symbol": "B", "path": "b_old", "manualDate": 50},
            {"symbol": "C", "path": "c_new", "manualDate": 10}]
    got = [r["path"] for r in order_reports(rows)]
    assert got == ["a_new", "b_new", "c_new", "a_old", "b_old"]


def test_backlog_runs_follow_within_minutes():
    from datetime import datetime, timedelta, timezone
    from app.scheduler import reports_due
    now = datetime.now(timezone.utc)
    assert reports_due(now, now - timedelta(minutes=8), now - timedelta(minutes=8), 0.1, 0.1)
    assert not reports_due(now, now - timedelta(minutes=2), now - timedelta(minutes=2), 0.1, 0.1)
    assert not reports_due(now, now - timedelta(minutes=8), now - timedelta(minutes=8), 3, 3)


def test_bracketed_costs_become_positive_and_tax_sign_reconciles():
    text = """ABC PLC
Interim Financial Statements for the three months ended 30 September 2026
Rs.
Revenue 1,000,000
Cost of sales (600,000)
Finance cost (20,000)
Profit before tax 200,000
Income tax expense (30,000)
Profit for the period 170,000
Total assets 5,000,000
Total equity 3,000,000
Total liabilities 2,000,000
Interest bearing borrowings 2,500,000
"""
    p = parse_statements(text)["period"]
    assert p["cogs"] == 600000 and p["finance_cost"] == 20000
    assert p["tax"] == 30000 and p["pbt"] - p["tax"] == p["net_income"]
    assert not p.get("debt")          # 2.5m borrowings > 2.0m total liabilities: not trusted


def test_normalize_period_fixes_stored_periods_and_keeps_tax_credits():
    from app.analytics.reports import normalize_period
    old = {"cogs": -600.0, "pbt": 200.0, "tax": -30.0, "net_income": 170.0, "debt": 900.0, "total_liabilities": 500.0}
    assert normalize_period(old) == {"cogs": 600.0, "pbt": 200.0, "tax": 30.0, "net_income": 170.0, "debt": None, "total_liabilities": 500.0}
    credit = {"pbt": 100.0, "tax": 20.0, "net_income": 120.0}       # tax credit: PBT - net income = -20
    assert normalize_period(credit)["tax"] == -20.0
    assert normalize_period(normalize_period(dict(old))) == normalize_period(dict(old))   # idempotent
