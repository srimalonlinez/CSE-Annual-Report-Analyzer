"""Rule-based ratio maths over stored financial statements. Pure functions, no I/O."""
from datetime import date

from .reports import normalize_period


def _div(a, b):
    return a / b if a is not None and b not in (None, 0) else None


def _pct(x):
    return None if x is None else x * 100


def enrich(p, shares):
    sh = p.get("shares") or shares
    g = p.get
    p["fcf"] = g("cfo") - g("capex") if g("cfo") is not None and g("capex") is not None else None
    p["ebitda"] = g("operating_income") + g("depreciation") if g("operating_income") is not None and g("depreciation") is not None else None
    p["net_margin"] = _pct(_div(g("net_income"), g("revenue")))
    p["turnover"] = _div(g("revenue"), g("total_assets"))
    p["leverage"] = _div(g("total_assets"), g("equity"))
    p["roe"] = _pct(_div(g("net_income"), g("equity")))
    p["current_ratio"] = _div(g("current_assets"), g("current_liabilities"))
    p["de"] = _div(g("debt"), g("equity"))
    if g("eps") is None:
        p["eps"] = _div(g("net_income"), sh)
    src = {"revenue": g("revenue"), "ebit": g("operating_income"), "ebitda": p["ebitda"], "ocf": g("cfo"),
           "fcf": p["fcf"], "book": g("equity"), "cash": g("cash"), "debt": g("debt"), "capex": g("capex")}
    p["ps"] = {k: _div(v, sh) for k, v in src.items()}
    return p


def checks(p):
    out, g, lab = [], p.get, p.get("label", "?")
    ta, tl, eq = g("total_assets"), g("total_liabilities"), g("equity")
    if None not in (ta, tl, eq) and abs(ta - tl - eq) > 0.02 * abs(ta):
        out.append(f"{lab}: assets differ from liabilities + equity by {abs(ta - tl - eq) / abs(ta) * 100:.1f}%")
    pbt, tax, ni = g("pbt"), g("tax"), g("net_income")
    if None not in (pbt, tax, ni) and abs(pbt - tax - ni) > 0.05 * max(abs(pbt), 1):
        out.append(f"{lab}: net income differs from pre-tax profit minus tax by {abs(pbt - tax - ni) / max(abs(pbt), 1) * 100:.1f}%")
    return out


def price_at(bars, end):
    """bars: [(iso_date, close)] sorted. Last close on or before `end`, if it is within 10 days."""
    best = None
    for d, c in bars:
        if d <= end:
            best = (d, c)
        else:
            break
    if best and (date.fromisoformat(end) - date.fromisoformat(best[0])).days <= 10:
        return best[1]
    return None


def dividend_summary(divs, price, eps_ttm, today=None):
    """Records may carry ex_date, record_date (CSE announcement) or neither (only a year, read from a report)."""
    today = today or date.today()
    allr = [d for d in divs if d.get("dps") is not None]
    if not allr:
        return None
    dated = [(d.get("ex_date") or d.get("record_date"), d) for d in allr]
    dated = [(x, d) for x, d in dated if x]
    ttm = sum(d["dps"] for x, d in dated if 0 <= (today - date.fromisoformat(x[:10])).days <= 365)
    by_year = {}
    for x, d in [(d.get("ex_date") or d.get("record_date"), d) for d in allr]:
        y = d.get("year") or (int(x[:4]) if x else None)
        if y:
            by_year[y] = by_year.get(y, 0) + d["dps"]
    last = max(dated, key=lambda t: t[0])[1] if dated else None
    payout = _pct(_div(ttm, eps_ttm)) if ttm and eps_ttm and eps_ttm > 0 else None
    return {"ttm_dps": ttm, "yield": _pct(_div(ttm, price)) if ttm else None, "payout": payout,
            "retained": None if payout is None else max(0, 100 - payout),
            "last_dps": last["dps"] if last else (by_year[max(by_year)] if by_year else None),
            "last_ex": last.get("ex_date") if last else None, "last_record": last.get("record_date") if last else None,
            "last_pay": last.get("pay_date") if last else None,
            "history": [{"year": y, "dps": v} for y, v in sorted(by_year.items())]}


def build(fin, price, shares, mcap, bars, today=None):
    A = sorted((dict(p) for p in fin.annual), key=lambda p: p["end"])
    Q = sorted((dict(p) for p in fin.quarterly), key=lambda p: p["end"])
    if not A and not Q:
        return {"periods": {"annual": [], "quarterly": []}}
    for p in A + Q:
        normalize_period(p)   # fixes signs/debt in periods stored by older parser versions or imported by hand
        enrich(p, shares)
    for i, p in enumerate(Q):
        win = Q[i - 3:i + 1] if i >= 3 else []
        p["eps_ttm"] = sum(q["eps"] for q in win) if win and all(q.get("eps") is not None for q in win) else None
    for p in A:
        p["eps_ttm"] = p["eps"]
    for p in A + Q:
        px = price_at(bars, p["end"]) if bars else None
        p["price"] = px
        p["pe"] = _div(px, p["eps_ttm"]) if p["eps_ttm"] and p["eps_ttm"] > 0 else None
        p["pb"] = _div(px, p["ps"]["book"])
    latest, la = (Q[-1] if Q else A[-1]), (A[-1] if A else Q[-1])
    prior = (Q[-2] if len(Q) > 1 else A[-2] if len(A) > 1 and not Q else None)
    # Full-year figures only: trailing four quarters, else the latest annual period. A single quarter's EPS or profit
    # would make P/E about 4x too high and ROE/ROA about 4x too low, so without a full year they stay empty.
    eps_ttm = latest.get("eps_ttm") or (A[-1].get("eps") if A else None)
    year = A[-1] if A else None
    chg = lambda k: _pct(_div(latest[k] - prior[k], abs(prior[k]))) if prior and latest.get(k) is not None and prior.get(k) else None
    return {
        "periods": {"annual": A, "quarterly": Q},
        "valuation": {"price": price, "eps": eps_ttm, "pe": _div(price, eps_ttm) if eps_ttm and eps_ttm > 0 else None,
                      "bvps": latest["ps"]["book"], "pb": _div(price, latest["ps"]["book"]),
                      "roe": year["roe"] if year else None,
                      "roa": _pct(_div(year.get("net_income"), year.get("total_assets"))) if year else None, "mcap": mcap},
        "anatomy": {"label": latest["label"], "revenue": latest.get("revenue"), "pat": latest.get("net_income"),
                    "rev_chg": chg("revenue"), "pat_chg": chg("net_income"),
                    "tiles": [{"k": k, "v": latest.get(f), "m": _pct(_div(latest.get(f), latest.get("revenue"))) if k != "REVENUE" else None}
                              for k, f in (("REVENUE", "revenue"), ("OPERATING", "operating_income"), ("PBT", "pbt"), ("PAT", "net_income"))]},
        "balance_dna": {"label": latest["label"], "current_ratio": latest["current_ratio"], "de": latest["de"],
                        "assets": latest.get("total_assets"), "current_assets": latest.get("current_assets"),
                        "non_current": None if latest.get("total_assets") is None or latest.get("current_assets") is None
                        else latest["total_assets"] - latest["current_assets"]},
        "capital": {"mcap": mcap, "debt": latest.get("debt"), "minority": latest.get("minority_interest") or 0,
                    "cash": latest.get("cash"),
                    "ev": None if mcap is None or latest.get("debt") is None or latest.get("cash") is None
                    else mcap + latest["debt"] + (latest.get("minority_interest") or 0) - latest["cash"]},
        "val_summary": {"mcap": mcap, "revenue": la.get("revenue"), "net_income": la.get("net_income")},
        "dividends": dividend_summary(fin.dividends, price, eps_ttm, today),
        "checks": [c for p in A + Q for c in checks(p)][:8],
    }
