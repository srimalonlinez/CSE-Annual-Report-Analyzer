"""AI-model 12-month forecast: a scikit-learn ridge regression on the stock's own daily log returns,
simulated forward with bootstrapped residuals. Pure functions, no I/O.

Min / Max are the 10th / 90th percentile of the simulated price paths at each month and Avg is their mean.
The model's predicted drift is shrunk 50% toward the risk-free rate (the `rf` assumption) so a short
history cannot produce extreme trends. Estimates of uncertainty, not predictions."""
import calendar
import zlib
from datetime import date, datetime

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .forecast import SLT

MIN_SESSIONS = 60   # below this the model has too few training rows
LOOKBACK = 20       # sessions of return history used as features
MONTH = 21          # trading sessions per month
STEPS = 12 * MONTH  # 252 sessions = 12 months
PATHS = 600
SHRINK = 0.5        # weight on the risk-free drift


def _features(R):
    """R: (m, LOOKBACK) most-recent-last log returns -> (m, 4) features."""
    cum = np.cumsum(R[:, ::-1], axis=1)  # log(c_t / c_{t-k-1})
    return np.column_stack([R[:, -5:].mean(axis=1), R.mean(axis=1), R.std(axis=1), cum.mean(axis=1)])


def _add_months(d: date, m: int) -> date:
    y, mo = divmod(d.month - 1 + m, 12)
    year, month = d.year + y, mo + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def ai_forecast(symbol, c, h=None, l=None, v=None, current_price=None, rf=9.0):
    """c/h/l/v: OHLCV arrays (oldest first). Only finite, positive closes are used.
    Returns {"enough": False, ...} when fewer than MIN_SESSIONS usable sessions exist."""
    c = np.asarray(c, dtype=float)
    c = c[np.isfinite(c) & (c > 0)]
    n = len(c)
    if n < MIN_SESSIONS:
        return {"enough": False, "bars": int(n), "need": MIN_SESSIONS}

    price0 = float(current_price) if current_price and current_price > 0 else float(c[-1])
    r = np.diff(np.log(c))
    W = sliding_window_view(r, LOOKBACK)
    X, y = _features(W[:-1]), r[LOOKBACK:]
    model = make_pipeline(StandardScaler(), Ridge(alpha=10.0)).fit(X, y)
    resid = y - model.predict(X)
    r2 = float(1 - (resid ** 2).sum() / max(((y - y.mean()) ** 2).sum(), 1e-12))
    resid = resid - resid.mean()

    cap = 3 * float(r.std())
    rf_daily = float(np.log1p(rf / 100) / 252)
    rng = np.random.default_rng(zlib.crc32(symbol.encode()) + 11)
    R, logp, snaps = np.tile(r[-LOOKBACK:], (PATHS, 1)), np.zeros(PATHS), [np.zeros(PATHS)]
    for t in range(1, STEPS + 1):
        mu = np.clip((1 - SHRINK) * model.predict(_features(R)) + SHRINK * rf_daily, -cap, cap)
        step = mu + rng.choice(resid, PATHS)
        R = np.concatenate([R[:, 1:], step[:, None]], axis=1)
        logp += step
        if t % MONTH == 0:
            snaps.append(logp.copy())

    prices = price0 * np.exp(np.array(snaps))  # (13, PATHS)
    lo, mid, hi = np.percentile(prices, 10, axis=1), prices.mean(axis=1), np.percentile(prices, 90, axis=1)
    for a in (lo, mid, hi):
        a[0] = price0
    start = datetime.now(SLT).date()
    pct = lambda x: round(float((x[-1] / price0 - 1) * 100), 2)
    rd = lambda x: [round(float(p), 4) for p in x]
    return {
        "enough": True, "current_price": round(price0, 4), "min_path": rd(lo), "avg_path": rd(mid), "max_path": rd(hi),
        "dates": [_add_months(start, m).isoformat() for m in range(13)],
        "pct": {"min": pct(lo), "avg": pct(mid), "max": pct(hi)},
        "model": {"name": "Ridge regression (scikit-learn)", "train_rows": int(len(y)), "r2_in_sample": round(r2, 4), "paths": PATHS},
        "bars": int(n),
    }
