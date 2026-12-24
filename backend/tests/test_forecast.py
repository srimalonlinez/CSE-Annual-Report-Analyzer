import numpy as np

from app.analytics.forecast import forecast, levels
from .helpers import generate_bars


def run(eps=10.0, rf=9, sym="CSLK.N0000", price=13.6):
    c, h, l, v = generate_bars(sym, price)
    return c, h, l, forecast(sym, "Capital Goods", price, .3678, -.2, eps, 5.0, rf, None, h, l)


def test_estimates_ordered_and_consistent():
    _, _, _, f = run()
    e = f["est"]
    assert e["min"] < e["avg"] < e["max"] and abs(e["avg_pct"] - (e["avg"] / f["price"] - 1) * 100) < 1e-9
    assert f["mc"][12]["p10"] == e["min"] and f["mc"][0]["p50"] == f["price"]


def test_one_valuation_framework_matches_reference_relations():
    _, _, _, f = run()
    assert [s["pr"] for s in f["scenarios"]] == [.30, .45, .25]
    assert f["base"] == f["scenarios"][1]["v"]                      # base case == base intrinsic value (no contradiction)
    assert abs(f["adj_pct"] - (f["adj"] / f["price"] - 1) * 100) < 1e-9
    assert f["adj"] < f["base"]                                     # risk haircut
    assert abs(f["sharpe"] - (f["adj_pct"] - 9) / 100 / f["vola"]) < 1e-12


def test_expected_drawdown_negative_and_support_resistance_bracket_price():
    c, h, l, f = run()
    assert f["dd"] < 0 and f["support"] <= f["price"] <= f["resistance"]
    s, r = levels(h, l, float(c[-1]))
    assert s <= c[-1] <= r


def test_without_eps_hides_valuation_but_keeps_risk():
    _, _, _, f = run(eps=None)
    assert f["scenarios"] is None and f["base"] is None and f["sharpe"] is None
    assert 0 <= f["risk"] <= 100 and f["risk_label"] in ("Low Risk", "Medium Risk", "High Risk") and f["est"]["max"] > f["est"]["min"]


def test_deterministic_per_symbol():
    assert run()[3]["est"] == run()[3]["est"]
