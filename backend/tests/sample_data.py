"""Synthetic statements used only inside unit tests of the analytics code. The app never uses them."""
import zlib
from datetime import date

import numpy as np


def _period(rng, label, end, rev, assets, scale, shares):
    cogs, opex = rev * rng.uniform(.55, .72), rev * rng.uniform(.08, .16)
    op = rev - cogs - opex
    fin = rev * rng.uniform(.01, .035)
    pbt = op - fin
    tax = max(0, pbt) * rng.uniform(.18, .28)
    ni = pbt - tax
    equity = assets * rng.uniform(.3, .48)
    liab = assets - equity
    cfo = ni + rev * .03 + ni * rng.uniform(-.6, .5)
    capex = assets * rng.uniform(.004, .03) * scale
    return {"label": label, "end": end, "revenue": rev, "cogs": cogs, "opex": opex, "operating_income": op,
            "finance_cost": fin, "pbt": pbt, "tax": tax, "net_income": ni, "depreciation": rev * .03,
            "total_assets": assets, "current_assets": assets * rng.uniform(.35, .5), "total_liabilities": liab,
            "current_liabilities": liab * rng.uniform(.35, .55), "equity": equity, "debt": liab * rng.uniform(.4, .6),
            "cash": assets * rng.uniform(.02, .06), "minority_interest": equity * rng.uniform(0, .04),
            "cfo": cfo, "capex": capex, "cfi": -capex * rng.uniform(1, 1.8),
            "cff": -(cfo - capex) + rev * rng.uniform(-.02, .04), "shares": shares}


def make_sample(symbol, mcap=None, price=None):
    rng = np.random.default_rng(zlib.crc32(symbol.encode()) + 7)
    shares = (mcap / price) if mcap and price else float(rng.integers(80, 900)) * 1e6
    base = (mcap or shares * float(rng.uniform(20, 120))) * rng.uniform(.4, 1.1)
    g = rng.uniform(.06, .22)
    annual = []
    for i, y in enumerate(range(2021, 2026)):
        rev = base * (1 + g) ** (i - 4)
        annual.append(_period(rng, f"FY{y % 100}", f"{y}-03-31", rev, rev * rng.uniform(1.8, 3.2), 1, shares))
    quarterly, rev_q = [], base / 4 * (1 + g) ** -1.5
    ends = [date(2023, 12, 31), date(2024, 3, 31), date(2024, 6, 30), date(2024, 9, 30), date(2024, 12, 31), date(2025, 3, 31),
            date(2025, 6, 30), date(2025, 9, 30), date(2025, 12, 31), date(2026, 3, 31), date(2026, 6, 30), date(2026, 9, 30)]
    for e in ends:
        rev_q *= 1 + g / 4 + float(rng.uniform(-.05, .08))
        fy_q = {3: "Q4", 6: "Q1", 9: "Q2", 12: "Q3"}[e.month]
        fy = e.year if e.month <= 3 else e.year + 1
        p = _period(rng, f"{fy_q} {fy % 100}", e.isoformat(), rev_q, rev_q * rng.uniform(7, 12), .25, shares)
        quarterly.append(p)
    eps_a = annual[-1]["net_income"] / shares
    divs = [{"year": y, "dps": round(max(.25, eps_a * rng.uniform(.15, .4)) * 4) / 4, "ex_date": f"{y}-06-26", "pay_date": f"{y}-07-16"}
            for y in range(2021, 2027) if y != 2022]
    return {"annual": annual, "quarterly": quarterly, "dividends": divs}
