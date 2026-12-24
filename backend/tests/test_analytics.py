from types import SimpleNamespace

import numpy as np

from app.analytics.forecast import forecast
from app.analytics.indicators import analyse, max_drawdown, rsi
from .helpers import generate_bars

CO = SimpleNamespace(symbol="TEST.N0000", name="Test PLC", sector="Banks", shares_m=100, eps=5.0)


def bars():
    c, h, l, v = generate_bars("TEST.N0000", 50.0)
    return {"c": c, "h": h, "l": l, "v": v}


def test_rsi_bounds_and_drawdown():
    assert rsi(np.arange(1, 40, dtype=float)) == 100.0
    assert max_drawdown([10, 5, 8]) == -0.5


def test_analyse_shape():
    a = analyse(CO, bars())
    assert abs(a["last"] - 50.0) < 1e-6
    assert a["buy"] + a["sell"] + a["neu"] == len(a["sig_"]) == 8
    assert np.isfinite(a["bbPos"]) and a["vola"] > 0


def test_forecast_cone_ordered():
    a = analyse(CO, bars())
    f = forecast("TEST.N0000", "Banks", a["last"], a["vola"], a["dd"], 5.0, a["exitDays"], 9)
    assert len(f["mc"]) == 13 and all(m["p10"] <= m["p50"] <= m["p90"] for m in f["mc"])
    assert abs(sum(s["pr"] for s in f["scenarios"]) - 1) < 1e-9 and 0 <= f["risk"] <= 100


def test_analyse_without_fundamentals():
    co = SimpleNamespace(symbol="X.N0000", name="X PLC", sector="Banks", shares_m=None, eps=None)
    a = analyse(co, bars())
    assert a["pe"] is None and a["div"] is None and a["mcap"] is None
    f = forecast("X.N0000", "Banks", a["last"], a["vola"], a["dd"], None, a["exitDays"], 9)
    assert f["scenarios"] is None and 0 <= f["risk"] <= 100
