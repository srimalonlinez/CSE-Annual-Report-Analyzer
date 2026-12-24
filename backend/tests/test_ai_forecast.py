import numpy as np

from app.analytics.ai_forecast import MIN_SESSIONS, ai_forecast
from .helpers import generate_bars


def run(n=300, price=13.6, rf=9, sym="CSLK.N0000", cur=None):
    c, h, l, v = generate_bars(sym, price, n)
    return ai_forecast(sym, c, h, l, v, cur, rf)


def test_shape_and_ordering():
    o = run()
    assert o["enough"] and o["current_price"] == 13.6
    for k in ("min_path", "avg_path", "max_path", "dates"):
        assert len(o[k]) == 13
    assert o["min_path"][0] == o["avg_path"][0] == o["max_path"][0] == 13.6
    assert all(lo <= m <= hi for lo, m, hi in zip(o["min_path"], o["avg_path"], o["max_path"]))
    assert o["min_path"][12] < o["max_path"][12] and abs(o["pct"]["avg"] - (o["avg_path"][12] / 13.6 - 1) * 100) < 0.01


def test_fewer_than_60_sessions():
    o = run(n=59)
    assert o == {"enough": False, "bars": 59, "need": MIN_SESSIONS}
    assert run(n=60)["enough"]


def test_deterministic_and_rf_shifts_drift():
    assert run() == run()
    assert run(rf=0)["pct"]["avg"] < run(rf=30)["pct"]["avg"]


def test_bad_rows_ignored_and_current_price_used():
    c, h, l, v = generate_bars("X.N0000", 50.0, 300)
    c[10] = np.nan
    c[20] = -1
    o = ai_forecast("X.N0000", c, h, l, v, current_price=55.0)
    assert o["enough"] and o["current_price"] == 55.0 and o["bars"] == 298
