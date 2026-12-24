"""Builds the snapshot from a real CSE quote, with or without price history."""


def base_snapshot(co):
    none = None
    return {"sym": co.symbol, "name": co.name, "sec": co.sector, "sh": co.shares_m, "eps": co.eps, "c": [],
            "last": none, "prev": none, "chg": 0, "chgP": 0, "hi52": none, "lo52": none, "hiY": none, "loY": none,
            "dayHi": none, "dayLo": none, "vol": 0, "turn": 0, "trades": 0, "mcap": none, "pe": none, "div": none,
            "turnAvg": 0, "exitDays": 9999.0}


def overlay_quote(a, q, eps):
    price, prev = q["price"], q["prev"]
    a.update(last=price, prev=prev, vol=q["volume"], turn=q["turnover"], trades=q["trades"], isin=q["isin"],
             beta_aspi=q["beta_aspi"], beta_sl20=q["beta_sl20"],
             chg=q["change"] if q["change"] is not None else price - prev,
             chgP=q["change_pct"] if q["change_pct"] is not None else (price / prev - 1) * 100)
    if q["hi"] and q["lo"] and q["hi"] >= q["lo"]:
        a.update(dayHi=q["hi"], dayLo=q["lo"])
    elif a.get("dayHi") is None:
        a.update(dayHi=price, dayLo=price)
    if q["hi52"] and q["lo52"]:
        a.update(hi52=q["hi52"], lo52=q["lo52"])
    a.update(par_value=q.get("par_value"), issue_date=q.get("issue_date"), mcap_pct=q.get("mcap_pct"))
    if q["mcap"]:
        a["mcap"] = q["mcap"]
        a["sh"] = round(q["mcap"] / price / 1e6, 2)  # derived: market cap / price
    if q.get("shares_issued"):
        a["sh"] = q["shares_issued"] / 1e6
    if not a.get("turnAvg"):  # no history yet: fall back to today's turnover
        a["turnAvg"] = q["turnover"]
        a["exitDays"] = 1e6 / (.15 * q["turnover"]) if q["turnover"] > 0 else 9999.0
    if eps and eps > 0:
        a["pe"], a["div"] = price / eps, eps * .3 / price * 100
    return a
