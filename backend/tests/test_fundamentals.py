from datetime import date
from types import SimpleNamespace

from app.analytics.fundamentals import build, checks, dividend_summary, price_at
from app.ingest.cse import normalize_ticks
from .sample_data import make_sample


def fin():
    d = make_sample("TEST.N0000")
    return SimpleNamespace(**d)


def test_sample_is_internally_consistent():
    f = fin()
    assert len(f.annual) == 5 and len(f.quarterly) == 12
    for p in f.annual + f.quarterly:
        assert abs(p["total_assets"] - p["total_liabilities"] - p["equity"]) < 1e-3 * p["total_assets"]
        assert abs(p["pbt"] - p["tax"] - p["net_income"]) < 1e-6 * abs(p["pbt"]) + 1
        assert checks(p) == []


def test_build_ratios():
    f = fin()
    bars = [("2025-03-30", 50.0), ("2025-03-31", 52.0)]
    out = build(f, 60.0, f.annual[-1]["shares"], 60.0 * f.annual[-1]["shares"], bars, today=date(2026, 12, 8))
    a = out["periods"]["annual"][-1]
    assert abs(a["fcf"] - (a["cfo"] - a["capex"])) < 1e-6
    assert abs(a["roe"] - a["net_margin"] * a["turnover"] * a["leverage"] / 1) < 1e-6 * abs(a["roe"]) + 1e-6  # DuPont
    assert a["price"] == 52.0 and out["periods"]["quarterly"][3]["eps_ttm"] is not None
    c = out["capital"]
    assert abs(c["ev"] - (c["mcap"] + c["debt"] + c["minority"] - c["cash"])) < 1
    assert out["valuation"]["pe"] and out["valuation"]["pb"] and out["checks"] == []


def test_dividends_ttm_and_history():
    d = dividend_summary([{"year": 2025, "dps": 1.0, "ex_date": "2025-06-26", "pay_date": "2025-07-16"},
                          {"year": 2026, "dps": 1.0, "ex_date": "2026-06-26", "pay_date": "2026-07-16"}],
                         price=100, eps_ttm=5.0, today=date(2026, 12, 8))
    assert d["ttm_dps"] == 1.0 and d["yield"] == 1.0 and d["payout"] == 20.0 and d["retained"] == 80.0
    assert [h["year"] for h in d["history"]] == [2025, 2026]


def test_price_at_gap_rule():
    assert price_at([("2025-03-20", 5.0)], "2025-03-31") is None
    assert price_at([("2025-03-28", 5.0)], "2025-03-31") == 5.0


def test_ticks_keep_latest_day_only():
    day1, day2 = 1_700_000_000_000, 1_700_000_000_000 + 86_400_000
    t = normalize_ticks({"chartData": [{"t": day1, "p": 1}, {"t": day2, "p": 2}, {"t": day2 + 60000, "p": 3}]})
    assert [x["p"] for x in t] == [2.0, 3.0]


def test_single_quarter_gives_no_full_year_ratios():
    # One stored quarter is not a year: P/E, ROE and ROA must stay empty instead of being ~4x off.
    f = fin()
    one = SimpleNamespace(annual=[], quarterly=[f.quarterly[-1]], dividends=[])
    v = build(one, 13.8, None, None, [])["valuation"]
    assert v["pe"] is None and v["roe"] is None and v["roa"] is None and v["pb"] is not None
    qs = [dict(q, eps=e) for q, e in zip(f.quarterly[-4:], (0.5, 0.6, 0.55, 0.63))]
    v4 = build(SimpleNamespace(annual=[], quarterly=qs, dividends=[]), 13.8, None, None, [])["valuation"]
    assert abs(v4["eps"] - 2.28) < 1e-9 and abs(v4["pe"] - 13.8 / 2.28) < 1e-9   # trailing four quarters


def test_stored_negative_costs_do_not_trigger_false_data_checks():
    f = fin()
    q = dict(f.quarterly[-1]); q["tax"] = -abs(q["tax"]); q["cogs"] = -abs(q.get("cogs") or 1)
    out = build(SimpleNamespace(annual=[], quarterly=[q], dividends=[]), 13.8, None, None, [])
    assert not any("pre-tax profit minus tax" in c for c in out["checks"])
