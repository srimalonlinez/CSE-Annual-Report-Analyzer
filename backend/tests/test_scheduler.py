from datetime import datetime, timedelta, timezone

from app.ingest.cse import SLT, normalize_chart
from app.ingest.jobs import pick_plan
from app.scheduler import quotes_due


def slt(y, m, d, h, mi=0):
    return datetime(y, m, d, h, mi, tzinfo=SLT)


# 2026-12-08 is a Tuesday, 2026-12-12 a Saturday
def test_first_start_runs_immediately():
    assert quotes_due(slt(2026, 12, 8, 10), None, None)


def test_waits_for_close_then_runs_once_per_day():
    done_morning = slt(2026, 12, 8, 9)
    assert not quotes_due(slt(2026, 12, 8, 14), done_morning, None)           # before 15:00
    assert quotes_due(slt(2026, 12, 8, 15, 5), done_morning, None)             # after close, only morning data
    assert not quotes_due(slt(2026, 12, 8, 16), slt(2026, 12, 8, 15, 10), None)  # already done after close


def test_weekend_skips_but_long_downtime_catches_up():
    assert not quotes_due(slt(2026, 12, 12, 16), slt(2026, 12, 11, 15, 30), None)
    assert quotes_due(slt(2026, 12, 12, 16), slt(2026, 12, 9, 15, 30), None)


def test_backoff_after_attempt():
    now = slt(2026, 12, 8, 16)
    assert not quotes_due(now, None, now - timedelta(minutes=10))
    assert quotes_due(now, None, now - timedelta(minutes=40))


def test_pick_plan_prefers_longest_and_needs_30():
    a, b = {"endpoint": "x", "period": 1}, {"endpoint": "x", "period": 5}
    assert pick_plan([(a, 1), (b, 240)]) == b
    assert pick_plan([(a, 1), (b, 12)]) is None


def test_chart_accepts_price_key_and_top_level_list():
    ms = int(datetime(2026, 3, 1, 18, 30, tzinfo=timezone.utc).timestamp() * 1000)
    bars = normalize_chart([{"t": ms, "p": 10.5, "q": 5}, {"t": ms + 3600000, "p": 11, "q": 7}])
    assert len(bars) == 1 and bars[0]["c"] == 11.0 and bars[0]["v"] == 12 and bars[0]["h"] == 11.0
