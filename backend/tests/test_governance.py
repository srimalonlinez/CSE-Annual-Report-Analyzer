import pytest

from app.analytics.governance import clean_record, top_holders


def test_clean_record_normalises_and_dedupes():
    r = clean_record({"symbol": " X.N0000 ", "directors": [{"name": "A B", "type": "independent"}, {"name": "a b"}, {"name": ""}],
                      "shareholders": [{"name": "H1", "shares": "1,000"}, {"name": "bad", "shares": "x"}, {"name": "", "shares": 5}]})
    assert r["symbol"] == "X.N0000" and [d["name"] for d in r["directors"]] == ["A B"]
    assert r["directors"][0]["type"] == "Independent Non-Executive" and r["directors"][0]["role"] == "Director"
    assert r["shareholders"] == [{"name": "H1", "shares": 1000.0, "pct": None}]


def test_clean_record_rejects_empty():
    with pytest.raises(ValueError):
        clean_record({"symbol": "X"})
    with pytest.raises(ValueError):
        clean_record({"directors": [{"name": "A"}]})


def test_top_holders_sorted_limited_and_pct():
    sh = [{"name": f"H{i}", "shares": i * 100, "pct": None} for i in range(1, 13)]
    t = top_holders(sh, shares_issued=10000)
    assert [h["name"] for h in t["holders"]][:2] == ["H12", "H11"] and len(t["holders"]) == 10
    assert t["holders"][0]["pct"] == pytest.approx(12.0) and t["top_pct"] == pytest.approx(sum(range(3, 13)) * 100 / 100)
    # the report's own percentage wins; without shares issued or pct the figure is unknown, not guessed
    assert top_holders([{"name": "A", "shares": 5, "pct": 7.5}], 100)["holders"][0]["pct"] == 7.5
    t2 = top_holders([{"name": "A", "shares": 5, "pct": None}])
    assert t2["holders"][0]["pct"] is None and t2["top_pct"] is None
