"""Transparent forecast models (no AI): a Monte Carlo fan for price uncertainty and an EPS x P/E valuation.
The simulation assumes returns average the risk-free rate, so it measures uncertainty, not a prediction."""
import zlib
from datetime import datetime, timedelta, timezone

import numpy as np

SECTOR_PE = {
    "Banks": 4.5, "Diversified Financials": 5, "Insurance": 8, "Capital Goods": 8,
    "Telecommunication Services": 9, "Food Beverage & Tobacco": 10, "Materials": 8, "Energy": 8,
    "Transportation": 7, "Health Care Equipment & Services": 12, "Utilities": 8,
    "Consumer Durables & Apparel": 8, "Consumer Services": 10, "Real Estate": 10,
    "Retailing": 10, "Software & Services": 12,
}
# name, probability, EPS growth, multiple adjustment
CASES = [("Bull", .30, .20, 1.10), ("Base", .45, .05, 1.0), ("Bear", .25, -.20, .80)]
SLT = timezone(timedelta(hours=5, minutes=30))


def levels(h, l, price, look=252, w=5):
    """Support = nearest swing low below price, resistance = nearest swing high above (look-back 1 year)."""
    hh, ll = np.asarray(h)[-look:], np.asarray(l)[-look:]
    n = len(hh)
    lows = [ll[i] for i in range(w, n - w) if ll[i] == ll[i - w:i + w + 1].min() and ll[i] < price]
    highs = [hh[i] for i in range(w, n - w) if hh[i] == hh[i - w:i + w + 1].max() and hh[i] > price]
    sup = max(lows) if lows else float(ll.min())
    res = min(highs) if highs else float(hh.max())
    return float(min(sup, price)), float(max(res, price))


def forecast(symbol, sector, last, vola, dd_hist, eps, exit_days, rf, pe=None, h=None, l=None, paths=1000):
    pe = SECTOR_PE.get(sector, 8) if pe is None else pe
    rng = np.random.default_rng(zlib.crc32(symbol.encode()))
    s, mu = vola / np.sqrt(252), (rf / 100 - .5 * vola ** 2) / 252
    p = last * np.exp(np.cumsum(mu + s * rng.standard_normal((paths, 252)), axis=1))
    mc = [{"m": 0, "p10": last, "p50": last, "p90": last, "mean": last}]
    for m in range(1, 13):
        col = p[:, 21 * m - 1]
        mc.append({"m": m, "p10": float(np.percentile(col, 10)), "p50": float(np.percentile(col, 50)),
                   "p90": float(np.percentile(col, 90)), "mean": float(col.mean())})
    full = np.concatenate([np.full((paths, 1), last), p], axis=1)
    dd_exp = float((full / np.maximum.accumulate(full, axis=1) - 1).min(axis=1).mean())  # mean worst drawdown per path
    e = mc[12]
    est = {"min": e["p10"], "avg": e["mean"], "max": e["p90"], "min_pct": (e["p10"] / last - 1) * 100,
           "avg_pct": (e["mean"] / last - 1) * 100, "max_pct": (e["p90"] / last - 1) * 100}
    sc = ev = base = adj = adj_pct = sharpe = None
    if eps and eps > 0:  # one valuation framework: every figure below derives from EPS x target P/E
        sc = [{"n": n, "pr": pr, "g": g, "v": eps * (1 + g) * pe * m, "pct": (eps * (1 + g) * pe * m / last - 1) * 100} for n, pr, g, m in CASES]
        ev = sum(x["pr"] * x["v"] for x in sc)
        base = sc[1]["v"]
        adj = base * (1 - min(.3, vola / 4))
        adj_pct = (adj / last - 1) * 100
        sharpe = (adj_pct - rf) / 100 / vola
    risk = round(40 * min(vola / .6, 1) + 30 * min(abs(dd_hist) / .5, 1) + 30 * min(exit_days / 30, 1))
    sup, res = levels(h, l, last) if h is not None and l is not None else (None, None)
    today = datetime.now(SLT).date()
    return {
        "pe": pe, "price": last, "start": today.isoformat(), "end": (today + timedelta(days=365)).isoformat(),
        "mc": mc, "est": est, "scenarios": sc, "ev": ev, "base": base, "adj": adj, "adj_pct": adj_pct,
        "risk": risk, "risk_label": "Low Risk" if risk < 34 else "Medium Risk" if risk < 67 else "High Risk",
        "vola": vola, "dd": dd_exp, "dd_hist": dd_hist, "sharpe": sharpe, "support": sup, "resistance": res,
    }
