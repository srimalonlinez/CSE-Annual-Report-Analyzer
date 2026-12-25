"""Peer comparison: comparable measures for every company in a sector, ranked within that sector.

Pure functions, no I/O: the API module loads companies, prices, statements and board data and passes them in. Every
figure comes from the CSE feed, from stored daily prices, or from stored statements through fundamentals.build (the
same rules as the Financials tab), so a number reads the same wherever it appears in the app."""
import math
import re
from collections import defaultdict
from datetime import date, timedelta
from statistics import median

import numpy as np

from .fundamentals import build
from .governance import top_holders
from .indicators import ann_vol, max_drawdown

MAX_COMPANIES = 5
LIQ_SESSIONS = 60                      # liquidity window, in market sessions
EXIT_SIZE, PARTICIPATION = 1e6, .15    # same assumption as the Snapshot liquidity card
FINANCIAL_SECTORS = {"Banks", "Diversified Financials", "Insurance"}
CHART_DAYS = {"3M": 91, "6M": 182, "1Y": 365}
STALE_DAYS = 548   # statements that ended more than ~18 months ago are not compared (annual reports are due in 5 months)

# key, label, group, display format, better ("high" | "low" | None = not coloured), help text, left out for financials
METRICS = [
    ("price", "Price", "Market", "rs", None, "Last traded price on the CSE.", False),
    ("mcap", "Market value", "Market", "big", None, "Share price × shares issued, from the CSE.", False),
    ("ret_1m", "1-month return", "Performance", "ret", "high", "Change in the last traded price over 1 month.", False),
    ("ret_3m", "3-month return", "Performance", "ret", "high", "Change in the last traded price over 3 months.", False),
    ("ret_6m", "6-month return", "Performance", "ret", "high", "Change in the last traded price over 6 months.", False),
    ("ret_1y", "1-year return", "Performance", "ret", "high", "Change in the last traded price over 1 year.", False),
    ("vol_1y", "Volatility (1 year)", "Risk", "pct", "low",
     "How much the price swings: annualised standard deviation of daily price changes over the last year.", False),
    ("dd_1y", "Worst fall from a high (1 year)", "Risk", "pct", "high",
     "Largest drop from a previous high during the last year. Closer to zero is better.", False),
    ("beta", "Beta vs ASPI", "Risk", "x", None,
     "From the CSE: how strongly the price moves with the All Share Price Index. Above 1 moves more than the market.", False),
    ("turnover", "Average daily turnover", "Liquidity", "big", "high",
     "Average value traded per market session over the last 60 sessions. Sessions without a trade count as zero.", False),
    ("traded_pct", "Sessions traded", "Liquidity", "pct0", "high",
     "Share of the last 60 market sessions in which the stock traded at least once.", False),
    ("exit_days", "Days to sell", "Liquidity", "days", "low",
     "Trading days needed to sell the amount shown without exceeding 15% of average daily turnover.", False),
    ("pe", "P/E", "Valuation", "x", "low",
     "Price ÷ full-year earnings per share (last four quarters, or the latest annual report). Empty for loss-makers "
     "and until a full year of results is stored.", False),
    ("pb", "P/B", "Valuation", "x", "low", "Price ÷ book value (equity) per share from the latest balance sheet.", False),
    ("ev_ebitda", "EV / EBITDA", "Valuation", "x", "low",
     "Enterprise value (market value + debt − cash) ÷ full-year operating profit before depreciation.", True),
    ("div_yield", "Dividend yield", "Valuation", "pct", "high",
     "Dividends with an ex-date in the last 12 months ÷ price. Only dividends the platform has recorded.", False),
    ("gross_margin", "Gross margin", "Profitability", "pct", "high",
     "(Revenue − cost of sales) ÷ revenue, from the latest statements.", True),
    ("op_margin", "Operating margin", "Profitability", "pct", "high",
     "Operating profit ÷ revenue, from the latest statements.", False),
    ("net_margin", "Net margin", "Profitability", "pct", "high", "Net profit ÷ revenue, from the latest statements.", False),
    ("roe", "Return on equity", "Profitability", "pct", "high", "Full-year net profit ÷ shareholders' equity.", False),
    ("de", "Debt / equity", "Balance sheet", "x", "low",
     "Borrowings ÷ shareholders' equity, latest balance sheet. Lower means less debt.", True),
    ("current_ratio", "Current ratio", "Balance sheet", "x", "high",
     "Current assets ÷ current liabilities. Above 1 means short-term assets cover short-term bills.", True),
    ("top20", "Held by largest shareholders", "Ownership & board", "pct", None,
     "Combined stake of the largest shareholders listed in the latest report (usually the top 20).", False),
    ("largest", "Largest single shareholder", "Ownership & board", "pct", None,
     "Stake of the single largest shareholder.", False),
    ("board", "Board size", "Ownership & board", "int", None, "Number of directors listed on the CSE.", False),
    ("independent", "Independent directors", "Ownership & board", "pct0", "high",
     "Share of directors described as independent.", False),
]
KEYS = [m[0] for m in METRICS]
RANKED = {m[0] for m in METRICS if m[4]} | {"mcap"}   # market value has no better or worse, but its rank is useful
NOT_FOR_FINANCIALS = [m[0] for m in METRICS if m[6]]
FINANCIALS_NOTE = ("Gross margin, EV/EBITDA, debt/equity and current ratio are left out for banks, finance companies "
                   "and insurers: deposits and policy liabilities make them misleading.")
_NON_INDEPENDENT = re.compile(r"non[\s-]*independent")


def metric_defs():
    return [{"key": k, "label": lab, "group": g, "fmt": f, "better": b, "help": h} for k, lab, g, f, b, h, _ in METRICS]


def price_on(closes, target):
    """closes: [(date, close)] sorted. Last close on or before `target`. When the stored history starts after the
    target by 10 days or less (it is about one year long), its first close stands in."""
    best = None
    for d, c in closes:
        if d > target:
            break
        best = c
    if best is None and closes and (closes[0][0] - target).days <= 10:
        best = closes[0][1]
    return best


def liquidity(rows, sessions):
    """rows: [(date, close, volume)]; sessions: the market's most recent session dates. Sessions without a trade count
    as zero turnover, so a stock that trades once a week does not look as liquid as one that trades every day.
    Returns (average daily turnover, % of sessions traded, days to sell EXIT_SIZE)."""
    if not sessions:
        return None, None, None
    wanted = set(sessions)
    traded = [c * v for d, c, v in rows if d in wanted and v > 0]
    turnover = sum(traded) / len(sessions)
    days = EXIT_SIZE / (PARTICIPATION * turnover) if turnover > 0 else None
    return turnover, len(traded) / len(sessions) * 100, days


def is_independent(director):
    """The CSE feed often puts the designation inside the name, e.g. 'K. (Non-Executive Independent Director) De Silva'."""
    text = f"{director.get('type') or ''} {director.get('name') or ''}".lower()
    return "independent" in text and not _NON_INDEPENDENT.search(text)


def _positive(x):
    return x if x is not None and x > 0 else None


def _iso_date(text):
    try:
        return date.fromisoformat(str(text)[:10])
    except ValueError:
        return None


def _fresh(period, ref):
    return period is not None and (ref - date.fromisoformat(period["end"][:10])).days <= STALE_DAYS


def _statement_figures(v, b, ref, short):
    """Fills v from fundamentals.build output `b`, using only statements that ended within STALE_DAYS of `ref`.
    Returns (periods, notes)."""
    Q, A = b["periods"]["quarterly"], b["periods"]["annual"]
    latest, year = (Q[-1] if Q else A[-1]), (A[-1] if A else None)   # the same periods the Financials tab uses
    kind = "quarter" if Q else "year"
    if not _fresh(latest, ref):
        return ({"latest": latest.get("label"), "latest_kind": kind, "full_year": None, "stale": True},
                [f"{short}: the latest stored statements ({latest.get('label')}) are more than 18 months old, "
                 "so they are not compared."])
    notes = []
    if year is not None and not _fresh(year, ref):
        notes.append(f"{short}: the latest stored full-year results ({year.get('label')}) are more than 18 months old, "
                     "so P/E, return on equity and EV/EBITDA are left out.")
        year = None
    val, cap = b["valuation"], b["capital"]
    # P/E uses the last four quarters, else the latest annual report; whichever it uses must be recent.
    v["pe"] = val.get("pe") if (Q and Q[-1].get("eps_ttm") is not None) or year else None
    v["roe"] = val.get("roe") if year else None
    v["pb"] = _positive(val.get("pb"))
    ev, ebitda = cap.get("ev"), (year or {}).get("ebitda")
    v["ev_ebitda"] = ev / ebitda if ev and ev > 0 and ebitda and ebitda > 0 else None
    rev = latest.get("revenue")
    if rev and rev > 0:   # margins are ratios within one period, so a single quarter is comparable
        if latest.get("cogs") is not None:
            v["gross_margin"] = (rev - latest["cogs"]) / rev * 100
        if latest.get("operating_income") is not None:
            v["op_margin"] = latest["operating_income"] / rev * 100
        v["net_margin"] = latest.get("net_margin")
    de = latest.get("de")
    v["de"] = de if de is not None and de >= 0 else None   # negative equity makes the ratio meaningless
    v["current_ratio"] = latest.get("current_ratio")
    return {"latest": latest.get("label"), "latest_kind": kind, "full_year": year.get("label") if year else None}, notes


def company_metrics(co, rows, calendar, fin=None, gov=None, today=None):
    """co: Company-like (symbol, name, sector, shares_m, quote). rows: [(date, close, volume)] sorted, trading days only.
    calendar: sorted market session dates. fin: Financials-like or None. gov: Governance-like or None."""
    q = co.quote or {}
    closes = [(d, c) for d, c, _ in rows]
    price = q.get("price") or (closes[-1][1] if closes else None)
    shares = q.get("shares_issued") or (co.shares_m * 1e6 if co.shares_m else None)
    mcap = q.get("mcap") or (price * shares if price and shares else None)
    v = dict.fromkeys(KEYS)
    v.update(price=price, mcap=mcap, beta=q.get("beta_aspi"))

    anchor = calendar[-1] if calendar else (closes[-1][0] if closes else None)
    if price and closes and anchor:
        for key, days in (("ret_1m", 30), ("ret_3m", 91), ("ret_6m", 182), ("ret_1y", 365)):
            base = price_on(closes, anchor - timedelta(days=days))
            v[key] = (price / base - 1) * 100 if base else None
    c = np.array([x for _, x in closes[-252:]], dtype=float)
    if len(c) >= 60:
        v["vol_1y"], v["dd_1y"] = ann_vol(c) * 100, max_drawdown(c) * 100
    v["turnover"], v["traded_pct"], v["exit_days"] = liquidity(rows, calendar[-LIQ_SESSIONS:])

    periods, checks, notes, has_statements = {}, [], [], False
    ref, short = anchor or today or date.today(), co.symbol.split(".")[0]
    if fin is not None and (fin.annual or fin.quarterly):
        b = build(fin, price, shares, mcap, [(d.isoformat(), x) for d, x in closes], today)
        v["div_yield"] = (b.get("dividends") or {}).get("yield")   # from dated announcements, not from statements
        periods, notes = _statement_figures(v, b, ref, short)
        has_statements = not periods.get("stale")
        checks = (b.get("checks") or []) if has_statements else []

    if gov is not None and gov.shareholders:
        as_of = _iso_date(getattr(gov, "as_of", None))
        if as_of and (ref - as_of).days > STALE_DAYS:
            notes.append(f"{short}: the latest stored shareholder list ({as_of:%d %b %Y}) is more than 18 months old, "
                         "so ownership is not compared.")
        else:
            th = top_holders(gov.shareholders, shares, n=20)
            top, first = th["top_pct"], (th["holders"][0]["pct"] if th["holders"] else None)
            v["top20"] = top if top is not None and 0 < top <= 100 else None   # over 100% means a misread register
            v["largest"] = first if first is not None and 0 < first <= 100 else None
    if gov is not None and gov.directors:   # directors come from the CSE company profile, refreshed weekly
        v["board"] = len(gov.directors)
        v["independent"] = sum(map(is_independent, gov.directors)) / len(gov.directors) * 100

    if co.sector in FINANCIAL_SECTORS:
        for k in NOT_FOR_FINANCIALS:
            v[k] = None
        notes.append(FINANCIALS_NOTE)
    return {"symbol": co.symbol, "name": co.name, "sector": co.sector, "values": v, "periods": periods,
            "checks": checks, "notes": notes, "has_statements": has_statements, "sessions": len(rows)}


def rank_table(rows):
    """rows: company_metrics() results. Ranks every measure within each sector, best first (largest first for market
    value). Ties share a rank. A tone needs at least three companies with the figure: top third 'good', bottom third
    'bad', the rest 'mid'. Returns ({symbol: {key: {rank, of, tone}}}, {sector: summary})."""
    by_sector = defaultdict(list)
    for r in rows:
        by_sector[r["sector"]].append(r)
    ranks, stats = defaultdict(dict), {}
    for sector, rs in by_sector.items():
        st = stats[sector] = {"companies": len(rs), "with_statements": sum(r["has_statements"] for r in rs),
                              "median": {}, "count": {}}
        for key, _, _, _, better, _, _ in METRICS:
            vals = [(r["symbol"], r["values"][key]) for r in rs if r["values"][key] is not None]
            st["count"][key] = len(vals)
            if not vals or key == "price":   # share prices are not comparable between companies
                continue
            st["median"][key] = median(x for _, x in vals)
            if key not in RANKED:
                continue
            n, high = len(vals), better != "low"
            for sym, x in vals:
                rank = 1 + sum(1 for _, y in vals if (y > x if high else y < x))
                pos = (rank - 1) / (n - 1) if n > 1 else 0.0
                tone = None if not better or n < 3 else "good" if pos < 1 / 3 else "bad" if pos > 2 / 3 else "mid"
                ranks[sym][key] = {"rank": rank, "of": n, "tone": tone}
    return dict(ranks), stats


def suggest_peers(base, rows, n=6):
    """Same sector, at least 20 sessions of price history, closest market value first. Distance is measured on a log
    scale, so Rs. 1bn is as close to Rs. 2bn as Rs. 10bn is to Rs. 20bn."""
    bm = base["values"]["mcap"]
    pool = [r for r in rows if r["symbol"] != base["symbol"] and r["sector"] == base["sector"]
            and r["values"]["mcap"] and r["sessions"] >= 20]
    dist = (lambda r: abs(math.log(r["values"]["mcap"] / bm))) if bm else (lambda r: -r["values"]["mcap"])
    return [{"symbol": r["symbol"], "name": r["name"], "mcap": r["values"]["mcap"], "has_statements": r["has_statements"]}
            for r in sorted(pool, key=dist)[:n]]


def rebase(closes, calendar, start):
    """closes: [(date, close)] sorted. Market sessions from `start` on, rebased to 100 at the first session with a price.
    A session without a trade carries the last traded price forward. Returns (dates, values)."""
    dates = [d for d in calendar if d >= start]
    last = None
    for d, c in closes:          # last traded price before the window opens
        if d >= start:
            break
        last = c
    px, vals = dict(closes), []
    for d in dates:
        last = px.get(d, last)
        vals.append(last)
    base = next((x for x in vals if x), None)
    return dates, [None if x is None or not base else round(x / base * 100, 2) for x in vals]
