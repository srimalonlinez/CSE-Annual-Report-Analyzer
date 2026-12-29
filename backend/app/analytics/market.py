"""Market-wide views, portfolio valuation and price alerts. Pure functions, no I/O."""
from collections import defaultdict

MIN_MOVER_TURNOVER = 500_000     # a top gainer/loser must have traded at least Rs. 500k today (filters one-lot moves)


def _q(c):
    return c.get("quote") or {}


def breadth(companies):
    """companies: [{symbol, sector, quote}] -> advancers / decliners / unchanged / not traded today."""
    out = {"up": 0, "down": 0, "flat": 0, "untraded": 0}
    for c in companies:
        q = _q(c)
        if not q.get("price"):
            continue
        if not q.get("volume"):
            out["untraded"] += 1
        elif (q.get("change_pct") or 0) > 0:
            out["up"] += 1
        elif (q.get("change_pct") or 0) < 0:
            out["down"] += 1
        else:
            out["flat"] += 1
    return out


def _row(c):
    q = _q(c)
    return {"symbol": c["symbol"], "name": c["name"], "sector": c["sector"], "price": q.get("price"), "change_pct": q.get("change_pct"),
            "turnover": q.get("turnover") or 0, "volume": q.get("volume") or 0}


def movers(companies, n=8, min_turnover=MIN_MOVER_TURNOVER):
    """Top gainers and losers (among stocks with real turnover today) and the most active by turnover."""
    traded = [_row(c) for c in companies if _q(c).get("price") and _q(c).get("volume")]
    liquid = [r for r in traded if r["turnover"] >= min_turnover and r["change_pct"] is not None]
    return {"gainers": sorted([r for r in liquid if r["change_pct"] > 0], key=lambda r: -r["change_pct"])[:n],
            "losers": sorted([r for r in liquid if r["change_pct"] < 0], key=lambda r: r["change_pct"])[:n],
            "active": sorted(traded, key=lambda r: -r["turnover"])[:n]}


def sector_stats(companies):
    """Per sector: market value, value-weighted % change today, turnover and breadth, from company quotes."""
    acc = defaultdict(lambda: {"mcap": 0.0, "w": 0.0, "turnover": 0.0, "up": 0, "down": 0, "companies": 0})
    for c in companies:
        q, s = _q(c), acc[c["sector"]]
        s["companies"] += 1
        if not q.get("price"):
            continue
        m = q.get("mcap") or 0
        s["mcap"] += m
        s["w"] += m * (q.get("change_pct") or 0)
        s["turnover"] += q.get("turnover") or 0
        s["up"] += (q.get("change_pct") or 0) > 0 and bool(q.get("volume"))
        s["down"] += (q.get("change_pct") or 0) < 0 and bool(q.get("volume"))
    rows = [{"sector": k, "mcap": v["mcap"], "change_pct": v["w"] / v["mcap"] if v["mcap"] else None, "turnover": v["turnover"],
             "up": v["up"], "down": v["down"], "companies": v["companies"]} for k, v in acc.items()]
    return sorted(rows, key=lambda r: -r["mcap"])


def holdings_value(holdings, quotes):
    """holdings: [{id, symbol, shares, avg_cost}]; quotes: {symbol: {name, sector, price, prev}}.
    -> (rows, totals). Cost and value in Rs.; day change uses the previous close."""
    rows, tot = [], {"cost": 0.0, "value": 0.0, "day": 0.0, "priced": 0}
    for h in holdings:
        q = quotes.get(h["symbol"]) or {}
        price, prev = q.get("price"), q.get("prev")
        cost = h["shares"] * h["avg_cost"]
        value = h["shares"] * price if price else None
        day = h["shares"] * (price - prev) if price and prev else None
        rows.append({**h, "name": q.get("name", h["symbol"]), "sector": q.get("sector"), "price": price, "cost": cost, "value": value,
                     "gain": None if value is None else value - cost, "gain_pct": None if value is None or not cost else (value / cost - 1) * 100,
                     "day": day, "day_pct": None if not price or not prev else (price / prev - 1) * 100})
        tot["cost"] += cost
        if value is not None:
            tot["value"] += value
            tot["priced"] += 1
        tot["day"] += day or 0
    tot["gain"] = tot["value"] - sum(r["cost"] for r in rows if r["value"] is not None)
    priced_cost = sum(r["cost"] for r in rows if r["value"] is not None)
    tot["gain_pct"] = (tot["gain"] / priced_cost * 100) if priced_cost else None
    for r in rows:
        r["weight"] = (r["value"] / tot["value"] * 100) if r["value"] and tot["value"] else None
    rows.sort(key=lambda r: -(r["value"] or 0))
    return rows, tot


KINDS = {"above": "Price rises to or above", "below": "Price falls to or below", "up_pct": "Rises by at least (% today)", "down_pct": "Falls by at least (% today)"}


def alert_hit(kind, target, quote):
    """True when the alert's condition holds for this quote."""
    price, pct = (quote or {}).get("price"), (quote or {}).get("change_pct")
    if kind == "above":
        return price is not None and price >= target
    if kind == "below":
        return price is not None and price <= target
    if kind == "up_pct":
        return pct is not None and pct >= target
    if kind == "down_pct":
        return pct is not None and pct <= -abs(target)
    return False
