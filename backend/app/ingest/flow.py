"""Buy/sell flow estimated from successive quote snapshots (pure functions, unit-tested).

The CSE's public feed gives cumulative day totals (share volume, trade count) and the last traded price, not the
order book. Each time the totals grow we know shares changed hands; the tick rule then labels that volume:
price up since the last snapshot = buyer-initiated, price down = seller-initiated, unchanged = same side as before.
It is an estimate of order flow, not a list of actual orders. One snapshot can contain several trades."""
TAPE_MAX = 40


def _new(day):
    return {"day": day, "buy": 0, "sell": 0, "neu": 0, "last_side": None}


def advance(old, new, now, day):
    """Return `new` (a normalized quote) with `flow` and `tape` carried forward from `old`.
    day = Sri Lanka trading date (YYYY-MM-DD). A new day, or counters going backwards, restarts the flow."""
    out = dict(new)
    o = old or {}
    flow, tape = dict(o.get("flow") or {}), list(o.get("tape") or [])
    base_ok = o.get("volume") is not None and o.get("price") and flow.get("day") == day \
        and (new.get("volume") or 0) >= (o.get("volume") or 0) and (new.get("trades") or 0) >= (o.get("trades") or 0)
    if not base_ok:
        flow, tape = _new(day), []          # first snapshot of the session: nothing to attribute yet
    else:
        dv = (new.get("volume") or 0) - (o.get("volume") or 0)
        dt = (new.get("trades") or 0) - (o.get("trades") or 0)
        if dv > 0 or dt > 0:
            p0, p1 = o["price"], new["price"]
            side = "buy" if p1 > p0 else "sell" if p1 < p0 else (flow.get("last_side") or "neu")
            flow[side] = flow.get(side, 0) + dv
            if side != "neu":
                flow["last_side"] = side
            tape.append({"t": now.isoformat(), "price": p1, "shares": dv, "trades": dt, "side": side})
            tape = tape[-TAPE_MAX:]
    out["flow"], out["tape"] = flow, tape
    return out


def pressure(flow):
    """-> {"buy","sell","neu","buy_pct","sell_pct"}; percentages are None until some volume is classified."""
    f = flow or {}
    b, s, n = f.get("buy", 0), f.get("sell", 0), f.get("neu", 0)
    tot = b + s
    return {"buy": b, "sell": s, "neu": n, "buy_pct": round(b / tot * 100, 1) if tot else None,
            "sell_pct": round(s / tot * 100, 1) if tot else None}
