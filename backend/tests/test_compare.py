from datetime import date, timedelta
from types import SimpleNamespace

from app.analytics.compare import (EXIT_SIZE, KEYS, PARTICIPATION, company_metrics, is_independent, liquidity, price_on,
                                   rank_table, rebase, suggest_peers)


def sessions(n, end=date(2026, 12, 24)):
    """n weekday sessions ending on `end`, oldest first."""
    out, d = [], end
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d -= timedelta(days=1)
    return out[::-1]


def company(symbol="AAA.N0000", sector="Capital Goods", quote=None):
    return SimpleNamespace(symbol=symbol, name=symbol.split(".")[0] + " PLC", sector=sector, shares_m=100.0, quote=quote)


def row(sym, sector="Capital Goods", sessions_=200, **vals):
    v = dict.fromkeys(KEYS)
    v.update(vals)
    return {"symbol": sym, "name": sym, "sector": sector, "values": v, "has_statements": "pe" in vals, "sessions": sessions_}


QUARTER = {"end": "2026-09-30", "label": "Sep 2026", "revenue": 1000e6, "cogs": -600e6, "operating_income": 150e6,
           "pbt": 120e6, "tax": -20e6, "net_income": 100e6, "equity": 5000e6, "debt": 1250e6, "total_assets": 9000e6,
           "total_liabilities": 4000e6, "current_assets": 3000e6, "current_liabilities": 2000e6, "cash": 500e6}
BOARD = [{"name": "A. (Independent Non-Executive Director) Perera", "type": ""}, {"name": "C. Silva", "type": "Executive"},
         {"name": "D. Fernando", "type": "Non-Executive"}, {"name": "E. Dias", "type": "Independent Non-Executive"}]


def test_price_on_takes_the_last_close_before_the_date_and_tolerates_a_short_history():
    closes = [(date(2026, 1, 5), 10.0), (date(2026, 2, 2), 12.0), (date(2026, 3, 2), 15.0)]
    assert price_on(closes, date(2026, 2, 20)) == 12.0
    assert price_on(closes, date(2025, 12, 30)) == 10.0   # history starts 6 days later: close enough
    assert price_on(closes, date(2025, 12, 1)) is None     # more than 10 days before the history starts


def test_liquidity_counts_sessions_without_a_trade_as_zero():
    cal = sessions(60)
    rows = [(d, 10.0, 10_000) for d in cal[::2]]   # trades every other session, Rs. 100,000 each time
    turnover, traded, days = liquidity(rows, cal)
    assert turnover == 50_000 and traded == 50
    assert abs(days - EXIT_SIZE / (PARTICIPATION * 50_000)) < 1e-9
    assert liquidity([], cal) == (0, 0, None)


def test_independent_directors_are_read_from_the_name_when_the_type_is_blank():
    assert is_independent({"name": "K. (Non-Executive Independent Director) De Silva", "type": ""})
    assert is_independent({"name": "A. Perera", "type": "Independent Non-Executive"})
    assert not is_independent({"name": "B. (Non-Independent Non-Executive Director) Fernando", "type": ""})
    assert not is_independent({"name": "C. Silva", "type": "Executive"})


def test_company_metrics_from_prices_statements_and_board():
    cal = sessions(260)
    rows = [(d, 100.0 + i * .1, 1000) for i, d in enumerate(cal)]   # steady climb, trades every session
    price = rows[-1][1]
    quote = {"price": price, "mcap": price * 100e6, "shares_issued": 100e6, "beta_aspi": 1.1}
    fin = SimpleNamespace(annual=[], quarterly=[dict(QUARTER)], dividends=[])
    gov = SimpleNamespace(shareholders=[{"name": "X", "shares": 30e6, "pct": None}, {"name": "Y", "shares": 20e6, "pct": None}],
                          directors=BOARD)
    r = company_metrics(company(quote=quote), rows, cal, fin, gov)
    v = r["values"]
    # bracketed cost of sales and tax are stored negative; the Financials-tab rules make them positive first
    assert abs(v["gross_margin"] - 40) < 1e-9 and abs(v["op_margin"] - 15) < 1e-9 and abs(v["net_margin"] - 10) < 1e-9
    assert abs(v["de"] - .25) < 1e-9 and abs(v["current_ratio"] - 1.5) < 1e-9
    assert abs(v["pb"] - price / 50) < 1e-9            # book value per share = 5,000m / 100m shares
    assert v["pe"] is None and v["roe"] is None         # one quarter is not a full year
    assert v["top20"] == 50 and v["largest"] == 30 and v["board"] == 4 and v["independent"] == 50
    assert v["traded_pct"] == 100 and v["beta"] == 1.1 and v["dd_1y"] == 0
    assert abs(v["ret_1y"] - (price / rows[0][1] - 1) * 100) < 1e-9
    assert v["ret_1m"] > 0 and v["vol_1y"] > 0
    assert r["periods"] == {"latest": "Sep 2026", "latest_kind": "quarter", "full_year": None}
    assert r["checks"] == [] and r["notes"] == [] and r["has_statements"] and r["sessions"] == 260


def test_company_without_history_or_statements_still_gets_market_figures():
    r = company_metrics(company(quote={"price": 20.0, "mcap": 2e9}), [], sessions(60))
    v = r["values"]
    assert v["price"] == 20.0 and v["mcap"] == 2e9
    assert v["ret_1m"] is None and v["vol_1y"] is None and v["exit_days"] is None and v["turnover"] == 0
    assert v["pe"] is None and r["periods"] == {} and not r["has_statements"]


def test_old_statements_are_not_compared():
    quote = {"price": 50.0, "mcap": 5e9, "shares_issued": 100e6}
    fin = SimpleNamespace(annual=[dict(QUARTER, end="2016-03-31", label="FY16")], quarterly=[], dividends=[])
    r = company_metrics(company(quote=quote), [], sessions(60), fin)
    assert r["periods"]["stale"] and not r["has_statements"] and "18 months" in r["notes"][0]
    assert all(r["values"][k] is None for k in ("pe", "pb", "gross_margin", "net_margin", "roe", "de"))
    # a recent quarter is used, but an old annual report must not supply the full-year EPS behind P/E
    fin = SimpleNamespace(annual=[dict(QUARTER, end="2024-03-31", label="FY24", eps=5.0)], quarterly=[dict(QUARTER)], dividends=[])
    r = company_metrics(company(quote=quote), [], sessions(60), fin)
    assert r["values"]["pe"] is None and r["values"]["roe"] is None and abs(r["values"]["net_margin"] - 10) < 1e-9
    assert r["periods"]["full_year"] is None and r["has_statements"] and "full-year" in r["notes"][0]
    # an old shareholder list is left out too; the board (from the CSE profile) is still compared
    gov = SimpleNamespace(as_of="2016-03-31", shareholders=[{"name": "X", "shares": 30e6, "pct": 30.0}], directors=BOARD)
    r = company_metrics(company(quote=quote), [], sessions(60), None, gov)
    assert r["values"]["top20"] is None and r["values"]["largest"] is None and r["values"]["board"] == 4
    assert "shareholder list (31 Mar 2016)" in r["notes"][0]


def test_financial_sectors_leave_out_measures_that_mislead():
    fin = SimpleNamespace(annual=[], quarterly=[dict(QUARTER)], dividends=[])
    r = company_metrics(company(sector="Banks", quote={"price": 50.0, "mcap": 5e9, "shares_issued": 100e6}), [], sessions(60), fin)
    v = r["values"]
    assert v["gross_margin"] is None and v["de"] is None and v["current_ratio"] is None and v["ev_ebitda"] is None
    assert abs(v["net_margin"] - 10) < 1e-9 and r["notes"]


def test_ranks_follow_each_measures_direction_and_share_ties():
    rows = [row("A", pe=5.0, ret_1m=10.0, mcap=5e9), row("B", pe=8.0, ret_1m=-2.0, mcap=1e9),
            row("C", pe=12.0, ret_1m=4.0, mcap=2e9), row("D", ret_1m=4.0, mcap=3e9), row("E", sector="Banks", pe=3.0)]
    ranks, stats = rank_table(rows)
    assert ranks["A"]["pe"] == {"rank": 1, "of": 3, "tone": "good"}   # lower P/E ranks first
    assert ranks["B"]["pe"]["tone"] == "mid" and ranks["C"]["pe"]["tone"] == "bad"
    assert ranks["C"]["ret_1m"]["rank"] == ranks["D"]["ret_1m"]["rank"] == 2 and ranks["B"]["ret_1m"]["rank"] == 4
    assert ranks["A"]["mcap"] == {"rank": 1, "of": 4, "tone": None}    # ranked, never coloured
    assert ranks["E"]["pe"] == {"rank": 1, "of": 1, "tone": None}      # banks ranked separately; too few to colour
    cg = stats["Capital Goods"]
    assert cg["median"]["pe"] == 8.0 and cg["count"]["pe"] == 3 and cg["companies"] == 4 and cg["with_statements"] == 3
    assert "price" not in cg["median"]


def test_peers_are_same_sector_and_closest_in_market_value():
    rows = [row("BASE", mcap=10e9), row("NEAR", mcap=12e9), row("FAR", mcap=100e9), row("SMALL", mcap=5e9),
            row("OTHER", sector="Banks", mcap=10e9), row("NOHIST", sessions_=5, mcap=10e9)]
    assert [p["symbol"] for p in suggest_peers(rows[0], rows, n=3)] == ["NEAR", "SMALL", "FAR"]


def test_rebase_starts_at_100_and_carries_prices_over_days_without_trades():
    cal = sessions(5)
    dates, vals = rebase([(cal[0] - timedelta(days=3), 8.0), (cal[1], 10.0), (cal[3], 12.0)], cal, cal[0])
    assert dates == cal and vals == [100.0, 125.0, 125.0, 150.0, 150.0]   # base: last trade before the window
    assert rebase([(cal[2], 20.0)], cal, cal[0])[1] == [None, None, 100.0, 100.0, 100.0]
    assert rebase([], cal, cal[0])[1] == [None] * 5
