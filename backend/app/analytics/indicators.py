"""Pure functions over numpy arrays. No web or database code here."""
import numpy as np


def sma(c, n, end=None):
    end = len(c) if end is None else end
    return float(np.mean(c[max(0, end - n):end]))


def ema(c, n):
    k, e, out = 2 / (n + 1), c[0], np.empty(len(c))
    for i, x in enumerate(c):
        e = x * k + e * (1 - k)
        out[i] = e
    return out


def rsi(c, n=14):
    d = np.diff(c[-(n + 1):])
    g, l = d[d > 0].sum(), -d[d < 0].sum()
    return 100.0 if l == 0 else float(100 - 100 / (1 + g / l))


def atr(h, l, c, n=14):
    tr = [max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1])) for i in range(len(c) - n, len(c))]
    return float(np.mean(tr))


def ann_vol(c):
    return float(np.diff(np.log(c)).std() * np.sqrt(252))


def max_drawdown(c):
    c = np.asarray(c)
    return float((c / np.maximum.accumulate(c) - 1).min())


def analyse(co, bars):
    """co: Company-like (symbol,name,sector,shares_m,eps). bars: dict of arrays c,h,l,v."""
    c, h, l, v = (np.asarray(bars[k], dtype=float) for k in ("c", "h", "l", "v"))
    last, prev = float(c[-1]), float(c[-2])
    y, ytd = c[-252:], c[-230:]
    s20, s50, s200 = sma(c, 20), sma(c, 50), sma(c, 200)
    sdv = float(c[-20:].std())
    bb = {"lo": s20 - 2 * sdv, "mid": s20, "up": s20 + 2 * sdv}
    bb_pos = (last - bb["lo"]) / (bb["up"] - bb["lo"])
    ml = ema(c, 12) - ema(c, 26)
    macd, sig = float(ml[-1]), float(ema(ml, 9)[-1])
    R, A = rsi(c), atr(h, l, c)
    mom = last / c[-11] - 1
    sigs = [
        ["Price vs SMA20", 1 if last > s20 else -1],
        ["Price vs SMA50", 1 if last > s50 else -1],
        ["Price vs SMA200", 1 if last > s200 else -1],
        ["SMA20 vs SMA50", 1 if s20 > s50 else -1],
        ["RSI(14)", 1 if R < 30 else -1 if R > 70 else 0],
        ["MACD histogram", 1 if macd - sig > 0 else -1],
        ["Bollinger position", 1 if bb_pos < .2 else -1 if bb_pos > .8 else 0],
        ["10-day momentum", 1 if mom > .02 else -1 if mom < -.02 else 0],
    ]
    buy, sell = sum(s[1] > 0 for s in sigs), sum(s[1] < 0 for s in sigs)
    cross = any(
        (sma(c, 50, len(c) - k) - sma(c, 200, len(c) - k)) * (sma(c, 50, len(c) - k - 1) - sma(c, 200, len(c) - k - 1)) < 0
        for k in range(1, 6)
    )
    v6, v6p = float(v[-126:].sum()), float(v[-252:-126].sum())
    turn_avg = float(np.mean(v[-60:] * c[-60:]))
    eps = co.eps
    return {
        "sym": co.symbol, "name": co.name, "sec": co.sector, "sh": co.shares_m, "eps": eps,
        "c": [round(float(x), 2) for x in c[-60:]],
        "last": last, "prev": prev, "chg": last - prev, "chgP": (last / prev - 1) * 100,
        "hi52": float(y.max()), "lo52": float(y.min()), "hiY": float(ytd.max()), "loY": float(ytd.min()),
        "dayHi": float(h[-1]), "dayLo": float(l[-1]), "vol": int(v[-1]), "turn": float(v[-1] * last),
        "trades": max(2, round(float(v[-1]) / 550)), "mcap": last * co.shares_m * 1e6 if co.shares_m else None,
        "s20": s20, "s50": s50, "s200": s200, "bb": bb, "bbPos": bb_pos, "macd": macd, "sig": sig,
        "R": R, "A": A, "sig_": sigs, "buy": buy, "sell": sell, "neu": len(sigs) - buy - sell, "cross": cross,
        "vtr": (v6 / v6p - 1) * 100 if v6p else 0.0, "turnAvg": turn_avg,
        "vola": ann_vol(y), "dd": max_drawdown(y), "pe": last / eps if eps and eps > 0 else None,
        "div": eps * .3 / last * 100 if eps and eps > 0 else None,
        "exitDays": 1e6 / (.15 * turn_avg) if turn_avg > 0 else 9999.0,
    }
