import asyncio
from datetime import datetime, timezone

import httpx
import pytest

from app.ingest.cse import CSEClient, ShapeError, normalize_chart

# 2026-03-02 00:00 Sri Lanka time = 2026-03-01T18:30Z. The date must stay 2 March.
SLT_MIDNIGHT_MS = int(datetime(2026, 3, 1, 18, 30, tzinfo=timezone.utc).timestamp() * 1000)
RAW = {"reqTradeSummery": {"chartData": [
    {"t": SLT_MIDNIGHT_MS + 86400000, "h": 11, "l": 9, "c": 10.5, "v": 100},
    {"t": SLT_MIDNIGHT_MS, "h": 12, "l": 10, "c": 11.0, "q": 250}]}}


def test_normalize_sorts_and_keeps_local_date():
    b = normalize_chart(RAW)
    assert [x["date"].day for x in b] == [2, 3] and b[0]["c"] == 11.0 and b[0]["v"] == 250


def test_shape_errors_are_loud():
    with pytest.raises(ShapeError):
        normalize_chart({"unexpected": 1})
    with pytest.raises(ShapeError):
        normalize_chart({"chartData": [{"x": 1}]})


def test_client_posts_symbol_form():
    seen = {}

    def handler(req: httpx.Request):
        seen["body"], seen["url"] = req.content.decode(), str(req.url)
        return httpx.Response(200, json=RAW)

    async def go():
        c = CSEClient(delay=0, transport=httpx.MockTransport(handler))
        try:
            return await c.bars("LOLC.N0000")
        finally:
            await c.aclose()

    assert len(asyncio.run(go())) == 2
    assert seen["body"] == "symbol=LOLC.N0000" and seen["url"].endswith("/api/chartData")


QUOTE = {"reqSymbolInfo": {"symbol": "ACL.N0000", "lastTradedPrice": 97.7, "previousClose": "97.60", "change": 0.1,
                           "changePercentage": 0.1, "hiTrade": 98, "lowTrade": 97.1, "p12HiPrice": 120, "p12LowPrice": 80,
                           "tdyShareVolume": 10002, "tdyTradeVolume": 35, "tdyTurnover": 977094,
                           "marketCap": 70219350432, "isin": "LK0011N00003"},
         "reqSymbolBetaInfo": {"betaValueSPSL": 1.46, "triASIBetaValue": 1.43}}


def test_quote_matches_cse_page_values():
    from app.ingest.cse import normalize_quote
    q = normalize_quote(QUOTE)
    assert (q["price"], q["prev"], q["hi"], q["lo"]) == (97.7, 97.6, 98, 97.1)
    assert (q["volume"], q["trades"], q["turnover"]) == (10002, 35, 977094.0)
    assert (q["beta_aspi"], q["beta_sl20"]) == (1.43, 1.46)
    with pytest.raises(ShapeError):
        normalize_quote({"reqSymbolInfo": {"name": "x"}})


def test_snapshot_without_history_uses_real_quote():
    from types import SimpleNamespace
    from app.analytics.snapshot import base_snapshot, overlay_quote
    from app.ingest.cse import normalize_quote
    co = SimpleNamespace(symbol="ACL.N0000", name="ACL CABLES PLC", sector="Capital Goods", shares_m=None, eps=None)
    a = overlay_quote(base_snapshot(co), normalize_quote(QUOTE), None)
    assert a["last"] == 97.7 and a["prev"] == 97.6 and a["dayLo"] == 97.1 and a["trades"] == 35
    assert abs(a["sh"] - 718.76) < 0.1 and a["pe"] is None and a["exitDays"] < 9999
