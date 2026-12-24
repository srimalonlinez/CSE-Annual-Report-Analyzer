"""Client for the CSE website's own public endpoints (https://www.cse.lk/api/).

These endpoints are undocumented and unofficial. Response shapes can change without notice, so the
parser fails loudly (ShapeError) instead of guessing. Run `python -m app.ingest.run probe SYMBOL`
to see the raw response on your machine. For a commercial product, get a data licence from the CSE.
"""
import asyncio
import os
from datetime import datetime, timedelta, timezone

import httpx

BASE = "https://www.cse.lk/api/"
SLT = timezone(timedelta(hours=5, minutes=30))
HEADERS = {
    "Content-Type": "application/x-www-form-urlencoded",
    "User-Agent": os.getenv("CSE_USER_AGENT", "Mozilla/5.0 (compatible; cse-platform/0.1)"),
    "Origin": "https://www.cse.lk",
    "Referer": "https://www.cse.lk/",
}
TIME_KEYS = ("t", "time", "date", "tradeDate")
VOL_KEYS = ("v", "q", "volume", "shareVolume", "qty")


class ShapeError(Exception):
    pass


def _pick(d, keys):
    return next((d[k] for k in keys if d.get(k) is not None), None)


def _day(x):
    """Trading day as midnight UTC of the Sri Lanka calendar date."""
    if isinstance(x, (int, float)):
        local = datetime.fromtimestamp(x / 1000 if x > 1e11 else x, tz=SLT)
        return datetime(local.year, local.month, local.day, tzinfo=timezone.utc)
    return datetime.strptime(str(x)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)


def _num(x):
    try:
        return None if x in (None, "") else float(str(x).replace(",", ""))
    except ValueError:
        return None


def normalize_quote(raw):
    """companyInfoSummery -> flat quote. Field names follow the CSE site's own payload; aliases cover the
    variants seen across its endpoints. Change and % change are derived when the feed omits them."""
    info = raw.get("reqSymbolInfo") if isinstance(raw, dict) else None
    if not info:
        raise ShapeError("No reqSymbolInfo in response: " + str(raw)[:300])
    beta = raw.get("reqSymbolBetaInfo") or {}
    prev = _num(_pick(info, ("previousClose", "prevClose")))
    price = _num(_pick(info, ("lastTradedPrice", "price"))) or _num(info.get("closingPrice")) or prev
    if not price:
        raise ShapeError("No price in quote. Keys: " + str(sorted(info)))
    prev = prev or price
    hi, lo = _num(_pick(info, ("hiTrade", "high"))), _num(_pick(info, ("lowTrade", "low")))
    if hi and lo and hi < lo:
        hi, lo = lo, hi
    change, pct = _num(info.get("change")), _num(_pick(info, ("changePercentage", "percentageChange")))
    if change is None:
        change = round(price - prev, 4)
    if pct is None:
        pct = round((price / prev - 1) * 100, 4) if prev else 0.0
    return {
        "id": int(_num(_pick(info, ("id", "stockId"))) or 0) or None,
        "price": price, "prev": prev, "change": change, "change_pct": pct,
        "hi": hi, "lo": lo,
        "hi52": _num(info.get("p12HiPrice")), "lo52": _num(info.get("p12LowPrice")),
        "volume": int(_num(_pick(info, ("tdyShareVolume", "shareVolume", "sharevolume"))) or 0),
        "trades": int(_num(_pick(info, ("tdyTradeVolume", "tradeVolume", "tradevolume"))) or 0),
        "turnover": _num(_pick(info, ("tdyTurnover", "tdyTurnOverVal", "turnover"))) or 0.0,
        "mcap": _num(info.get("marketCap")), "isin": info.get("isin"), "issue_date": info.get("issueDate"),
        "mcap_pct": _num(info.get("marketCapPercentage")), "par_value": _num(_pick(info, ("parValue", "par"))),
        "shares_issued": _num(_pick(info, ("quantityIssued", "issuedQty", "sharesIssued"))),
        "beta_aspi": _num(beta.get("triASIBetaValue")), "beta_sl20": _num(beta.get("betaValueSPSL")),
    }


def parse_trade_summary(raw):
    """tradeSummary (every security in one call) -> {symbol: partial quote}. Only fields the payload really has are
    returned, so a missing field never overwrites a stored value with a guess. Raises ShapeError if nothing parses."""
    items = raw.get("reqTradeSummery") if isinstance(raw, dict) else raw
    if not isinstance(items, list):
        raise ShapeError("No reqTradeSummery list: " + str(raw)[:200])
    keys = {"price": ("price", "lastTradedPrice"), "prev": ("previousClose", "prevClose"), "hi": ("high", "hiTrade"),
            "lo": ("low", "lowTrade"), "change": ("change",), "change_pct": ("percentageChange", "changePercentage"),
            "volume": ("sharevolume", "shareVolume", "tdyShareVolume"),
            "trades": ("tradevolume", "tradeVolume", "tdyTradeVolume"), "turnover": ("turnover", "tdyTurnover")}
    out = {}
    for it in items:
        sym = it.get("symbol") if isinstance(it, dict) else None
        part = {k: v for k, v in ((k, _num(_pick(it, ks))) for k, ks in keys.items()) if v is not None} if sym else {}
        if sym and part.get("price"):
            for k in ("volume", "trades"):
                if k in part:
                    part[k] = int(part[k])
            out[sym] = part
    if not out:
        raise ShapeError("No security with a symbol and price in tradeSummary. Keys: " + str(sorted(items[0]) if items else []))
    return out


CLOSE_KEYS = ("c", "p", "price", "close", "closePrice")


def normalize_chart(raw):
    """Chart payload -> daily bars (one per Sri Lanka calendar day; intraday ticks are aggregated)."""
    node = raw.get("reqTradeSummery", raw) if isinstance(raw, dict) else raw
    items = node if isinstance(node, list) else (node.get("chartData") if isinstance(node, dict) else None)
    if not items:
        raise ShapeError("No chartData in response: " + str(raw)[:300])
    out = {}
    for it in items:
        t, c = _pick(it, TIME_KEYS), _pick(it, CLOSE_KEYS)
        if t is None or c is None:
            raise ShapeError("Unexpected chart item keys: " + str(sorted(it)))
        c = float(c)
        h = float(it["h"]) if it.get("h") is not None else c
        l = float(it["l"]) if it.get("l") is not None else c
        v = int(float(_pick(it, VOL_KEYS) or 0))
        day, prev = _day(t), None
        prev = out.get(day)
        out[day] = {"date": day, "c": c, "h": max(h, prev["h"]) if prev else h,
                    "l": min(l, prev["l"]) if prev else l, "v": v + (prev["v"] if prev else 0)}
    return [out[k] for k in sorted(out)]


def normalize_ticks(raw):
    """Intraday payload -> [{"t": epoch_ms, "p": price}] for the latest trading day present."""
    node = raw.get("reqTradeSummery", raw) if isinstance(raw, dict) else raw
    items = node if isinstance(node, list) else (node.get("chartData") if isinstance(node, dict) else None)
    if not items:
        raise ShapeError("No chartData in response: " + str(raw)[:200])
    pts = []
    for it in items:
        t, p = _pick(it, TIME_KEYS), _pick(it, CLOSE_KEYS)
        if isinstance(t, (int, float)) and p is not None:
            pts.append((int(t if t > 1e11 else t * 1000), float(p)))
    if not pts:
        raise ShapeError("No timestamped prices. Keys: " + str(sorted(items[0])))
    pts.sort()
    last_day = datetime.fromtimestamp(pts[-1][0] / 1000, tz=SLT).date()
    return [{"t": t, "p": p} for t, p in pts if datetime.fromtimestamp(t / 1000, tz=SLT).date() == last_day]


class CSEClient:
    def __init__(self, delay=1.0, transport=None, chart_params=None):
        self.http = httpx.AsyncClient(base_url=BASE, headers=HEADERS, timeout=20, transport=transport)
        self.delay, self.chart_params = delay, chart_params or {}

    async def post(self, path, **form):
        r = await self.http.post(path.lstrip("/"), data=form)
        r.raise_for_status()
        await asyncio.sleep(self.delay)  # be polite: one request per second by default
        return r.json()

    async def post_params(self, path, **params):
        """POST with the symbol in the query string (companyProfile takes it there)."""
        r = await self.http.post(path.lstrip("/"), params=params)
        r.raise_for_status()
        await asyncio.sleep(self.delay)
        return r.json()

    async def quote_raw(self, symbol):
        return await self.post("companyInfoSummery", symbol=symbol)

    async def quote(self, symbol):
        return normalize_quote(await self.quote_raw(symbol))

    async def trade_summary(self):
        return parse_trade_summary(await self.post("tradeSummary"))

    async def chart_raw(self, symbol):
        return await self.post("chartData", symbol=symbol, **self.chart_params)

    async def bars(self, symbol):
        return normalize_chart(await self.chart_raw(symbol))

    async def history(self, plan, symbol, stock_id):
        """plan = {"endpoint": ..., "period": ...}, found by jobs.ensure_plan()."""
        if plan["endpoint"] == "companyChartDataByStock":
            raw = await self.post("companyChartDataByStock", stockId=stock_id, period=plan["period"])
        else:
            raw = await self.post("chartData", symbol=symbol, chartId=stock_id, period=plan["period"])
        return normalize_chart(raw)

    async def aclose(self):
        await self.http.aclose()
