import numpy as np

from app.analytics.technicals import TF, compute, cross_state, rating, tally
from .helpers import generate_bars


def bars(n=300, price=80.0, sym="T.N0000"):
    c, h, l, v = generate_bars(sym, price, n)
    return c, h, l, v.astype(float)


def test_rating_thresholds_match_reference_screens():
    assert rating(-5 / 19) == "SELL" and rating(-1 / 11) == "NEUTRAL" and rating(-4 / 8) == "SELL"
    assert rating(.6) == "STRONG BUY" and rating(-.6) == "STRONG SELL" and rating(.1) == "BUY"


def test_confidence_is_largest_share():
    sigs = [{"signal": 1}] * 3 + [{"signal": 0}] * 8 + [{"signal": -1}] * 8
    t = tally(sigs)
    assert round(t["confidence"], 1) == 42.1 and (t["buy"], t["neu"], t["sell"]) == (3, 8, 8)


def test_counts_add_up_for_every_timeframe():
    for tf in TF:
        o = compute(*bars(), tf)
        assert o["osc"]["total"] == 11
        assert o["ma"]["total"] == len(o["ma"]["signals"]) >= 6
        assert o["overall"]["total"] == o["ma"]["total"] + o["osc"]["total"]
        assert o["overall"]["buy"] == o["ma"]["buy"] + o["osc"]["buy"]
        assert not np.isnan([s["value"] or 0 for s in o["osc"]["signals"]]).any()


def test_1m_matches_reference_structure():
    o = compute(*bars(), "1M")
    assert [s["name"] for s in o["ma"]["signals"]] == ["SMA 5", "SMA 10", "SMA 20", "SMA 50", "SMA 200", "EMA 5", "EMA 10", "EMA 20"]
    assert o["bollinger"]["period"] == 5 and o["windows"] == [5, 10, 20]


def test_bollinger_position_and_vwap():
    o = compute(*bars(), "1M")
    b = o["bollinger"]
    assert b["lower"] < b["basis"] < b["upper"]
    assert abs(b["pos_pct"] - (o["price"] - b["lower"]) / (b["upper"] - b["lower"]) * 100) < 1e-9
    assert o["vwap"] and o["vwap"] > 0  # the reference screen showed 0.00; we compute it
    c, h, l, v = bars()
    assert compute(c, h, l, np.zeros_like(v), "1M")["vwap"] is None


def test_cross_state_and_event():
    up = np.r_[np.linspace(100, 60, 250), np.linspace(60, 61, 5)]
    assert cross_state(up)["state"] == "death"
    flip = np.r_[np.linspace(100, 50, 230), np.linspace(50, 120, 30)]
    s = [cross_state(flip[:i])["state"] for i in range(200, 261)]
    assert "death" in s and "golden" in s
    assert cross_state(np.arange(100.0))["state"] is None


def test_volume_trend_needs_252_sessions():
    assert compute(*bars(200), "1M")["volume_trend"] is None
    vt = compute(*bars(300), "1M")["volume_trend"]
    assert vt["current"] > 0 and vt["previous"] > 0


def test_short_history_still_computes():
    o = compute(*bars(65), "1Y")
    assert o["osc"]["total"] == 11 and o["cross"]["state"] is None
