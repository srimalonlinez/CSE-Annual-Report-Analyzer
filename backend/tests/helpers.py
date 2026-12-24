"""Synthetic price series used only inside unit tests (never by the app)."""
import zlib

import numpy as np


def generate_bars(symbol, last_price, days=300):
    r = np.random.default_rng(zlib.crc32(symbol.encode()) + 1)
    sd = .012 + r.random() * .014
    steps = np.maximum(.5, 1 + sd * r.standard_normal(days))
    c = (last_price * (.8 + r.random() * .4)) * np.cumprod(steps)
    c *= last_price / c[-1]
    u = sd * (.3 + r.random(days))
    v = ((3e3 + r.random(days) * 5e4) * (.15 if last_price > 100 else 1)).astype(int)
    return c, c * (1 + u), c * (1 - u), v
