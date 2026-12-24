from datetime import datetime, timedelta, timezone

import pytest

from app.ingest import flow
from app.ingest.cse import SLT, ShapeError, normalize_quote, parse_trade_summary
from app.ingest.live import market_status, merge_summary, needs_refresh


def slt(y, m, d, h, mi):
    return datetime(y, m, d, h, mi, tzinfo=SLT)


def test_market_status_hours():
    assert market_status(slt(2026, 12, 17, 9, 10))["state"] == "pre_open"      # Thursday
    assert market_status(slt(2026, 12, 17, 10, 0)) == {"state": "open", "live": True, "label": "Market open"}
    assert market_status(slt(2026, 12, 17, 14, 40))["state"] == "closing"
    assert not market_status(slt(2026, 12, 17, 15, 0))["live"]
    assert not market_status(slt(2026, 12, 17, 8, 59))["live"]
    assert not market_status(slt(2026, 12, 19, 11, 0))["live"]                  # Saturday
    assert market_status(datetime(2026, 12, 17, 4, 30, tzinfo=timezone.utc))["state"] == "open"  # 10:00 SLT


def test_needs_refresh():
    now = datetime(2026, 12, 17, 5, 0, tzinfo=timezone.utc)
    assert needs_refresh(now, None)
    assert not needs_refresh(now, now - timedelta(seconds=10))
    assert needs_refresh(now, now - timedelta(seconds=16))


# The CSE page for Cable Solutions PLC (CSLK.N0000): last 14.20, +0.20 (1.43%), prev 14.00, day range 14.50-14.00,
# share volume 267,137, trades 60, turnover 3,750,561, market cap 6,683,465,720, betas 1.52 / 2.23.
CSLK = {"reqSymbolInfo": {"id": 6052, "lastTradedPrice": 14.2, "change": 0.2, "changePercentage": 1.43, "closingPrice": 14.2,
                          "previousClose": 14.0, "hiTrade": 14.5, "lowTrade": 14.0, "tdyShareVolume": 267137, "tdyTradeVolume": 60,
                          "tdyTurnover": 3750561.0, "marketCap": 6683465720.0, "marketCapPercentage": 0.09, "isin": "LK0494N00001"},
        "reqSymbolBetaInfo": {"triASIBetaValue": 1.52, "betaValueSPSL": 2.23}}


def test_quote_matches_cse_page_values():
    q = normalize_quote(CSLK)
    assert (q["price"], q["prev"], q["change"], q["change_pct"]) == (14.2, 14.0, 0.2, 1.43)
    assert (q["hi"], q["lo"], q["volume"], q["trades"], q["turnover"]) == (14.5, 14.0, 267137, 60, 3750561.0)
    assert (q["mcap"], q["beta_aspi"], q["beta_sl20"]) == (6683465720.0, 1.52, 2.23)


def test_quote_derives_missing_change_and_fixes_swapped_range():
    info = {"lastTradedPrice": 14.2, "previousClose": 14.0, "hiTrade": 14.0, "lowTrade": 14.5}
    q = normalize_quote({"reqSymbolInfo": info})
    assert q["change"] == pytest.approx(0.2) and q["change_pct"] == pytest.approx(1.4286, abs=1e-3)
    assert (q["hi"], q["lo"]) == (14.5, 14.0)


def test_trade_summary_partial_fields():
    rows = parse_trade_summary({"reqTradeSummery": [
        {"symbol": "CSLK.N0000", "price": 14.2, "high": 14.5, "low": 14.0, "change": 0.2, "sharevolume": 267137, "tradevolume": 60},
        {"symbol": "JKH.N0000", "price": None}, {"name": "no symbol", "price": 3}]})
    assert list(rows) == ["CSLK.N0000"] and rows["CSLK.N0000"]["volume"] == 267137 and "turnover" not in rows["CSLK.N0000"]
    with pytest.raises(ShapeError):
        parse_trade_summary({"reqTradeSummery": [{"foo": 1}]})
    with pytest.raises(ShapeError):
        parse_trade_summary({"unexpected": []})


def test_merge_summary_keeps_other_fields_and_skips_unchanged():
    old = normalize_quote(CSLK)
    assert merge_summary(old, {"price": 14.2, "volume": 267137, "trades": 60, "hi": 14.5, "lo": 14.0}) is None
    new = merge_summary(old, {"price": 14.3, "volume": 268000, "trades": 62})
    assert new["price"] == 14.3 and new["mcap"] == old["mcap"] and new["change"] == pytest.approx(0.3)
    assert new["change_pct"] == pytest.approx(2.1429, abs=1e-3)


def test_flow_tick_rule_and_session_reset():
    t0 = datetime(2026, 12, 17, 5, 0, tzinfo=timezone.utc)
    q0 = {"price": 14.0, "volume": 1000, "trades": 10}
    a = flow.advance(None, q0, t0, "2026-12-17")
    assert a["flow"]["buy"] == a["flow"]["sell"] == 0 and a["tape"] == []     # first snapshot: nothing attributed
    b = flow.advance(a, {"price": 14.2, "volume": 1500, "trades": 12}, t0, "2026-12-17")
    assert b["flow"]["buy"] == 500 and b["tape"][-1]["side"] == "buy" and b["tape"][-1]["trades"] == 2
    c = flow.advance(b, {"price": 14.1, "volume": 1800, "trades": 15}, t0, "2026-12-17")
    assert c["flow"]["sell"] == 300
    d = flow.advance(c, {"price": 14.1, "volume": 2000, "trades": 16}, t0, "2026-12-17")  # unchanged price: same side as before
    assert d["flow"]["sell"] == 500 and d["tape"][-1]["side"] == "sell"
    same = flow.advance(d, {"price": 14.1, "volume": 2000, "trades": 16}, t0, "2026-12-17")
    assert len(same["tape"]) == len(d["tape"])                                  # no new trade, no new event
    nxt = flow.advance(d, {"price": 14.3, "volume": 100, "trades": 2}, t0, "2026-12-18")  # new session restarts
    assert nxt["flow"]["buy"] == nxt["flow"]["sell"] == 0 and nxt["tape"] == []
    p = flow.pressure(d["flow"])
    assert p["buy_pct"] == 50.0 and p["sell_pct"] == 50.0 and flow.pressure(None)["buy_pct"] is None
