"""Rule-based technical analysis (no AI). Pure numpy; every signal is a documented rule.
Ratings use TradingView-style scoring: score = (buy - sell) / signals; NEUTRAL within +-0.1, STRONG beyond +-0.5."""
import numpy as np

from .indicators import atr, ema

NAN = float("nan")
# timeframe -> MA windows, RSI period, VWAP look-back (sessions)
TF = {"Day": {"w": (3, 5, 10), "rsi": 7, "vwap": 5}, "1M": {"w": (5, 10, 20), "rsi": 14, "vwap": 20},
      "6M": {"w": (20, 50, 100), "rsi": 14, "vwap": 126}, "1Y": {"w": (50, 100, 200), "rsi": 14, "vwap": 252}}
MIN_BARS = 60


def _f(x):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else float(x)


def _sg(x):
    return 1 if x > 0 else -1 if x < 0 else 0


def rating(score):
    return ("STRONG BUY" if score > .5 else "BUY" if score >= .1 else "NEUTRAL" if score > -.1 else "SELL" if score >= -.5 else "STRONG SELL")


def tally(sigs):
    n = len(sigs)
    b, s = sum(x["signal"] > 0 for x in sigs), sum(x["signal"] < 0 for x in sigs)
    z = n - b - s
    score = (b - s) / n if n else 0.0
    return {"buy": b, "neu": z, "sell": s, "total": n, "score": score, "rating": rating(score),
            "confidence": max(b, z, s) / n * 100 if n else 0.0,
            "pct": {"buy": b / n * 100 if n else 0, "neu": z / n * 100 if n else 0, "sell": s / n * 100 if n else 0}}


def roll(x, n, fn):
    out = np.full(len(x), NAN)
    for i in range(n - 1, len(x)):
        out[i] = fn(x[i - n + 1:i + 1])
    return out


def sma_s(x, n):
    return roll(x, n, np.mean)


def rsi_series(c, n=14):
    d = np.diff(c)
    g, l = np.where(d > 0, d, 0.), np.where(d < 0, -d, 0.)
    out = np.full(len(c), NAN)
    if len(d) < n:
        return out
    ag, al = g[:n].mean(), l[:n].mean()
    out[n] = 100. if al == 0 else 100 - 100 / (1 + ag / al)
    for i in range(n, len(d)):
        ag, al = (ag * (n - 1) + g[i]) / n, (al * (n - 1) + l[i]) / n
        out[i + 1] = 100. if al == 0 else 100 - 100 / (1 + ag / al)
    return out


def stoch(k_src_hi, k_src_lo, x, n=14, a=3, b=3):
    hh, ll = roll(k_src_hi, n, np.max), roll(k_src_lo, n, np.min)
    raw = np.where((hh - ll) > 0, (x - ll) / (hh - ll) * 100, 50.)
    k = sma_s(raw, a)
    return k, sma_s(k, b)


def adx_di(h, l, c, n=14):
    up, dn = h[1:] - h[:-1], l[:-1] - l[1:]
    pdm, mdm = np.where((up > dn) & (up > 0), up, 0.), np.where((dn > up) & (dn > 0), dn, 0.)
    tr = np.maximum.reduce([h[1:] - l[1:], abs(h[1:] - c[:-1]), abs(l[1:] - c[:-1])])
    m = len(tr)
    pdi, mdi, adx = np.full(m, NAN), np.full(m, NAN), np.full(m, NAN)
    if m < 2 * n:
        return pdi, mdi, adx
    s_tr, s_p, s_m = tr[:n].sum(), pdm[:n].sum(), mdm[:n].sum()
    dx = []
    for i in range(n - 1, m):
        if i >= n:
            s_tr, s_p, s_m = s_tr - s_tr / n + tr[i], s_p - s_p / n + pdm[i], s_m - s_m / n + mdm[i]
        pdi[i], mdi[i] = (100 * s_p / s_tr, 100 * s_m / s_tr) if s_tr else (0., 0.)
        dx.append(100 * abs(pdi[i] - mdi[i]) / (pdi[i] + mdi[i]) if pdi[i] + mdi[i] else 0.)
    a = np.mean(dx[:n])
    adx[2 * n - 2] = a
    for j in range(n, len(dx)):
        a = (a * (n - 1) + dx[j]) / n
        adx[n - 1 + j] = a
    return pdi, mdi, adx


def ultimate(h, l, c):
    pc = np.r_[c[0], c[:-1]]
    lo, hi = np.minimum(l, pc), np.maximum(h, pc)
    bp, tr = c - lo, hi - lo
    avg = lambda n: roll(bp, n, np.sum) / np.where(roll(tr, n, np.sum) == 0, NAN, roll(tr, n, np.sum))
    return 100 * (4 * avg(7) + 2 * avg(14) + avg(28)) / 7


def oscillators(c, h, l):
    sigs = []

    def add(name, val, sig):
        sigs.append({"name": name, "value": _f(val), "signal": sig})

    r = rsi_series(c, 14)[-1]
    add("RSI (14)", r, 0 if np.isnan(r) else 1 if r < 30 else -1 if r > 70 else 0)
    k, d = stoch(h, l, c)
    add("Stochastic %K (14,3,3)", k[-1], 0 if np.isnan(k[-1]) or np.isnan(d[-1]) else 1 if k[-1] < 20 and k[-1] > d[-1] else -1 if k[-1] > 80 and k[-1] < d[-1] else 0)
    tp = (h + l + c) / 3
    m = sma_s(tp, 20)
    md = roll(tp, 20, lambda w: np.mean(abs(w - w.mean())))
    cci = (tp - m) / (0.015 * np.where(md == 0, NAN, md))
    add("CCI (20)", cci[-1], 0 if np.isnan(cci[-2:]).any() else 1 if cci[-1] < -100 and cci[-1] > cci[-2] else -1 if cci[-1] > 100 and cci[-1] < cci[-2] else 0)
    pdi, mdi, adx = adx_di(h, l, c)
    ok = not np.isnan([pdi[-1], mdi[-1], adx[-1], pdi[-2], mdi[-2]]).any()
    add("ADX (14)", adx[-1], 0 if not ok else 1 if adx[-1] > 20 and pdi[-2] < mdi[-2] and pdi[-1] > mdi[-1] else -1 if adx[-1] > 20 and pdi[-2] > mdi[-2] and pdi[-1] < mdi[-1] else 0)
    med = (h + l) / 2
    ao = sma_s(med, 5) - sma_s(med, 34)
    add("Awesome Oscillator", ao[-1], 0 if np.isnan(ao[-2:]).any() else 1 if ao[-1] > 0 and ao[-1] > ao[-2] else -1 if ao[-1] < 0 and ao[-1] < ao[-2] else 0)
    mom = c[10:] - c[:-10]
    add("Momentum (10)", mom[-1], _sg(mom[-1] - mom[-2]) if len(mom) > 1 else 0)
    ml = ema(c, 12) - ema(c, 26)
    sg = ema(ml, 9)
    add("MACD level (12,26)", ml[-1], _sg(ml[-1] - sg[-1]))
    rs = rsi_series(c, 14)
    sk, sd = stoch(rs, rs, rs)
    add("Stochastic RSI (3,3,14,14)", sk[-1], 0 if np.isnan(sk[-1]) or np.isnan(sd[-1]) else 1 if sk[-1] < 20 and sk[-1] > sd[-1] else -1 if sk[-1] > 80 and sk[-1] < sd[-1] else 0)
    hh, ll = roll(h, 14, np.max), roll(l, 14, np.min)
    wr = np.where((hh - ll) > 0, (hh - c) / (hh - ll) * -100, NAN)
    add("Williams %R (14)", wr[-1], 0 if np.isnan(wr[-2:]).any() else 1 if wr[-1] < -80 and wr[-1] > wr[-2] else -1 if wr[-1] > -20 and wr[-1] < wr[-2] else 0)
    e13 = ema(c, 13)
    bbp = (h - e13) + (l - e13)
    up_t, dn_t = e13[-1] > e13[-2], e13[-1] < e13[-2]
    add("Bull Bear Power", bbp[-1], 1 if up_t and bbp[-1] < 0 and bbp[-1] > bbp[-2] else -1 if dn_t and bbp[-1] > 0 and bbp[-1] < bbp[-2] else 0)
    uo = ultimate(h, l, c)[-1]
    add("Ultimate Oscillator", uo, 0 if np.isnan(uo) else 1 if uo > 70 else -1 if uo < 30 else 0)
    return sigs


def cross_state(c):
    n = len(c)
    if n < 200:
        return {"state": None, "need": 200}
    sm = lambda p, e: float(np.mean(c[e - p:e]))
    s50, s200 = sm(50, n), sm(200, n)
    ago = None
    for k in range(1, 6):
        if n - k - 1 >= 200 and (sm(50, n - k) - sm(200, n - k)) * (sm(50, n - k - 1) - sm(200, n - k - 1)) < 0:
            ago = k - 1
            break
    return {"state": "death" if s50 < s200 else "golden", "sma50": s50, "sma200": s200, "event_days_ago": ago}


def compute(c, h, l, v, tf="1M", turnover_today=None):
    c, h, l, v = (np.asarray(x, dtype=float) for x in (c, h, l, v))
    cfg, n, price = TF[tf], len(c), float(c[-1])
    w = cfg["w"]
    ma = []
    for p in sorted(set(w) | {50, 200}):
        if n >= p:
            x = float(np.mean(c[-p:]))
            ma.append({"name": f"SMA {p}", "value": x, "signal": _sg(price - x)})
    for p in w:
        if n >= p:
            x = float(ema(c, p)[-1])
            ma.append({"name": f"EMA {p}", "value": x, "signal": _sg(price - x)})
    osc = oscillators(c, h, l)
    ma_t, osc_t, all_t = tally(ma), tally(osc), tally(ma + osc)
    bbn = max(5, w[0])
    boll = None
    if n >= bbn:
        basis, sd = float(np.mean(c[-bbn:])), float(np.std(c[-bbn:]))
        lo, up = basis - 2 * sd, basis + 2 * sd
        boll = {"period": bbn, "lower": lo, "basis": basis, "upper": up, "pos_pct": (price - lo) / (up - lo) * 100 if up > lo else 50.0}
    lb = min(cfg["vwap"], n)
    tp, vol = ((h + l + c) / 3)[-lb:], v[-lb:]
    vwap = float((tp * vol).sum() / vol.sum()) if vol.sum() > 0 else None
    base = float(np.mean(v[-21:-1] * c[-21:-1])) if n > 5 else 0
    today = turnover_today if turnover_today is not None else float(v[-1] * c[-1])
    surge = (today / base - 1) * 100 if base > 0 else None
    vt = None
    if n >= 252:
        cur, prev = float(v[-126:].sum()), float(v[-252:-126].sum())
        vt = {"current": cur, "previous": prev, "pct": (cur / prev - 1) * 100 if prev > 0 else None}
    rs = rsi_series(c, cfg["rsi"])[-1]
    ml = ema(c, 12) - ema(c, 26)
    macd, sig = float(ml[-1]), float(ema(ml, 9)[-1])
    return {
        "tf": tf, "bars": n, "price": price, "overall": all_t, "ma": ma_t | {"signals": ma}, "osc": osc_t | {"signals": osc},
        "bollinger": boll, "windows": list(w),
        "sma": {str(p): (float(np.mean(c[-p:])) if n >= p else None) for p in w}, "vwap": vwap,
        "cross": cross_state(c), "volume_surge_pct": surge, "volume_trend": vt,
        "rsi": {"value": _f(rs), "period": cfg["rsi"], "status": None if np.isnan(rs) else "OVERSOLD" if rs < 30 else "OVERBOUGHT" if rs > 70 else "NEUTRAL"},
        "macd": {"macd": macd, "signal": sig, "hist": macd - sig, "status": "Bullish momentum" if macd - sig > 0 else "Bearish momentum"},
        "atr": float(atr(h, l, c, 14)) if n > 15 else None,
    }
