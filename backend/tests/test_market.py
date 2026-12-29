from app.analytics.market import alert_hit, breadth, holdings_value, movers, sector_stats


def co(sym, sector, price, change_pct, volume, turnover, mcap=1e9):
    q = None if price is None else {"price": price, "change_pct": change_pct, "volume": volume, "turnover": turnover, "mcap": mcap}
    return {"symbol": sym, "name": sym + " PLC", "sector": sector, "quote": q}


COS = [co("A", "Banks", 10, 2.0, 1000, 2e6, 3e9), co("B", "Banks", 20, -1.0, 500, 1e6, 1e9), co("C", "Energy", 5, 0.0, 100, 5e5),
       co("D", "Energy", 7, 4.0, 0, 0), co("E", "Energy", 9, 9.0, 10, 9e3), co("F", "Energy", None, None, None, None)]


def test_breadth_counts_untraded_separately():
    assert breadth(COS) == {"up": 2, "down": 1, "flat": 1, "untraded": 1}


def test_movers_ignore_thinly_traded_jumps():
    m = movers(COS)
    assert [r["symbol"] for r in m["gainers"]] == ["A"]          # E rose 9% on Rs. 9k turnover: left out
    assert [r["symbol"] for r in m["losers"]] == ["B"]
    assert [r["symbol"] for r in m["active"]] == ["A", "B", "C", "E"]


def test_sector_change_is_value_weighted():
    banks = next(s for s in sector_stats(COS) if s["sector"] == "Banks")
    assert banks["mcap"] == 4e9 and abs(banks["change_pct"] - (3e9 * 2 + 1e9 * -1) / 4e9) < 1e-9 and (banks["up"], banks["down"]) == (1, 1)


def test_holdings_value_gain_weight_and_day_change():
    rows, tot = holdings_value([{"id": "1", "symbol": "A", "shares": 100, "avg_cost": 8.0}, {"id": "2", "symbol": "Z", "shares": 10, "avg_cost": 5.0}],
                               {"A": {"name": "A PLC", "sector": "Banks", "price": 10.0, "prev": 9.5}})
    a = rows[0]
    assert a["value"] == 1000 and a["gain"] == 200 and abs(a["gain_pct"] - 25) < 1e-9 and a["day"] == 50 and a["weight"] == 100
    assert rows[1]["value"] is None and tot["value"] == 1000 and tot["gain"] == 200 and abs(tot["gain_pct"] - 25) < 1e-9 and tot["priced"] == 1


def test_alert_conditions():
    q = {"price": 10.0, "change_pct": -6.0}
    assert alert_hit("above", 10, q) and not alert_hit("above", 10.5, q)
    assert alert_hit("below", 10, q) and alert_hit("down_pct", 5, q) and not alert_hit("up_pct", 5, q)
    assert not alert_hit("above", 1, {})
