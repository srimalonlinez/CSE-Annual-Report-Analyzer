from datetime import date, datetime

from app.analytics.ownership import (classify, discount, group_of, holder_key, listed_index, listing_date, look_through, mix,
                                     movements, owners, quarter_end, split_account, stake_edges, table_date, timeline,
                                     ultimate_parent)
from app.analytics.reports import parse_public, parse_shareholders

LISTED = listed_index([("CTHR.N0000", "C T Holdings PLC"), ("MELS.N0000", "Melstacorp PLC"), ("AGST.N0000", "Agstar PLC"),
                       ("AGST.X0000", "Agstar PLC")])


def test_spelling_variants_share_one_key():
    assert holder_key("J.B. Cocoshell (Pvt) Ltd") == holder_key("J.B. COCOSHELL (PVT) LTD") == "jbcocoshell"
    assert holder_key("MR WNS CANAGARATNA") == holder_key("Mr W.N S.Canagaratna")
    assert holder_key("C T Holdings PLC") == holder_key("CT HOLDINGS PLC")


def test_margin_and_custody_accounts_reveal_the_beneficial_owner():
    assert split_account("SAMPATH BANK PLC/MR. ABISHEK SITHAMPALAM") == ("MR. ABISHEK SITHAMPALAM", "SAMPATH BANK PLC")
    assert split_account("BANK OF CEYLON A/C NDB WEALTH GROWTH FUND") == ("NDB WEALTH GROWTH FUND", "BANK OF CEYLON")
    assert split_account("HATTON NATIONAL BANK PLC A/C NO.4 (HNB RETIREMENT PENSION FUND)") == ("HNB RETIREMENT PENSION FUND", "HATTON NATIONAL BANK PLC")
    assert split_account("DEUTSCHE BANK AG-NATIONAL EQUITY FUND") == ("NATIONAL EQUITY FUND", "DEUTSCHE BANK AG")
    assert split_account("Ajita De Zoysa & Company Limited") == ("Ajita De Zoysa & Company Limited", None)
    assert split_account("BANK OF CEYLON NO. 1 ACCOUNT") == ("BANK OF CEYLON NO. 1 ACCOUNT", None)


def test_holder_types():
    assert classify("CT HOLDINGS PLC", None, LISTED) == ("listed", "CTHR.N0000")
    assert classify("Agstar PLC", None, LISTED) == ("listed", "AGST.N0000")          # ordinary shares preferred
    assert classify("Employees Trust Fund Board")[0] == "state"
    assert classify("NDB WEALTH GROWTH FUND", "BANK OF CEYLON")[0] == "fund"
    assert classify("J.B. Cocoshell (Pvt) Ltd")[0] == "company"
    assert classify("MR. A.M. WEERASINGHE")[0] == "individual"
    assert classify("C.DISSANAYAKE", "ASSETLINE FINANCE PLC")[0] == "individual"
    assert classify("BANK OF CEYLON NO. 1 ACCOUNT")[0] == "nominee"
    assert classify("Union Assurance PLC")[0] == "institution"


def test_owners_add_up_every_account_of_one_beneficial_owner():
    rows = owners([{"name": "Mr. A. Silva", "shares": 600, "pct": 6.0}, {"name": "Seylan Bank PLC/MR A SILVA", "shares": 400, "pct": 4.0},
                   {"name": "Melstacorp PLC", "shares": 2000, "pct": 20.0}], LISTED)
    assert [r["name"] for r in rows] == ["Melstacorp PLC", "Mr. A. Silva"]
    silva = rows[1]
    assert silva["shares"] == 1000 and silva["pct"] == 10.0 and silva["via"] == ["Seylan Bank PLC"] and len(silva["accounts"]) == 2
    assert rows[0]["type"] == "listed" and rows[0]["symbol"] == "MELS.N0000"
    parts = {p["type"]: p["pct"] for p in mix(rows)}
    assert parts == {"listed": 20.0, "individual": 10.0, "rest": 70.0}
    # without a reported %, it is worked out from shares issued
    assert owners([{"name": "X (Pvt) Ltd", "shares": 50, "pct": None}], shares_issued=1000)[0]["pct"] == 5.0


def test_movements_use_percentages_so_bonus_issues_are_not_buying():
    before = owners([{"name": "A (Pvt) Ltd", "shares": 100, "pct": 10.0}, {"name": "Mr B. Perera", "shares": 50, "pct": 5.0},
                     {"name": "Mr C. Fernando", "shares": 30, "pct": 3.0}, {"name": "Mr D. Silva", "shares": 20, "pct": 2.0}])
    after = owners([{"name": "A (PVT) LTD", "shares": 200, "pct": 10.0},           # 1:1 bonus issue, same %
                    {"name": "Mr B. Perera", "shares": 160, "pct": 8.0}, {"name": "Mr C. Fernando", "shares": 20, "pct": 1.0},
                    {"name": "Mr E. Dias", "shares": 60, "pct": 3.0}])
    rows, s = movements(before, after)
    st = {r["name"]: r["status"] for r in rows}
    assert st == {"A (PVT) LTD": "same", "Mr B. Perera": "up", "Mr C. Fernando": "down", "Mr E. Dias": "new", "Mr D. Silva": "left"}
    assert rows[0]["status"] == "new" and abs(next(r for r in rows if r["status"] == "up")["change_pp"] - 3.0) < 1e-9
    assert (s["new"], s["left"], s["up"], s["down"]) == (1, 1, 1, 1) and s["top_before"] == 20.0 and s["top_after"] == 22.0


def test_timeline_follows_the_newest_largest_holders():
    s1 = owners([{"name": "A (Pvt) Ltd", "shares": 10, "pct": 10.0}])
    s2 = owners([{"name": "A (Pvt) Ltd", "shares": 12, "pct": 12.0}, {"name": "Mr B. Perera", "shares": 5, "pct": 5.0}])
    t = timeline([("2026-06-30", s1), ("2026-09-30", s2)])
    assert t["dates"] == ["2026-06-30", "2026-09-30"]
    assert [(x["name"], x["values"]) for x in t["series"]] == [("A (Pvt) Ltd", [10.0, 12.0]), ("Mr B. Perera", [None, 5.0])]


def test_control_map_look_through_value_group_and_ultimate_parent():
    latest = {
        "MELS.N0000": ("2026-09-30", owners([{"name": "Mr D. Perera", "shares": 1, "pct": 60.0}], LISTED)),
        "CTHR.N0000": ("2026-09-30", owners([{"name": "Melstacorp PLC", "shares": 1, "pct": 55.0}], LISTED)),
        "AGST.N0000": ("2026-09-30", owners([{"name": "C T Holdings PLC", "shares": 1, "pct": 30.0},
                                             {"name": "Melstacorp PLC", "shares": 1, "pct": 10.0}], LISTED)),
    }
    edges = stake_edges(latest)
    assert {(e["parent"], e["child"], e["pct"]) for e in edges} == {("MELS.N0000", "CTHR.N0000", 55.0), ("CTHR.N0000", "AGST.N0000", 30.0),
                                                                    ("MELS.N0000", "AGST.N0000", 10.0)}
    kids, lt = look_through("MELS.N0000", edges, {"CTHR.N0000": 10e9, "AGST.N0000": 2e9})
    assert lt == 0.55 * 10e9 + 0.10 * 2e9 and kids[0]["child"] == "CTHR.N0000" and kids[0]["relation"].startswith("Controls")
    assert abs(discount(2.85e9, lt) - 50.0) < 1e-9 and discount(5e9, 0) is None
    assert ultimate_parent("AGST.N0000", edges, threshold=20) == ["AGST.N0000", "CTHR.N0000", "MELS.N0000"]
    assert ultimate_parent("AGST.N0000", edges) == ["AGST.N0000"]          # 30% is not control
    assert group_of("AGST.N0000", edges) == {"AGST.N0000", "CTHR.N0000", "MELS.N0000"}
    loop = edges + [{"parent": "AGST.N0000", "child": "MELS.N0000", "pct": 51.0, "as_of": "2026-09-30"}]
    assert ultimate_parent("CTHR.N0000", loop) == ["CTHR.N0000", "MELS.N0000", "AGST.N0000"]   # cross-holding loop stops


def test_snapshot_dates():
    ms = int(datetime(2026, 9, 30, 0, 0).timestamp() * 1000)
    assert listing_date(1774895400000) == "2026-03-31"                     # midnight Sri Lanka time
    assert listing_date(1774895400000, "cmt/upload_report_file/1_1830000000000.pdf") is None   # uploaded too long after
    assert listing_date(None) is None and listing_date(ms) is not None
    assert quarter_end(date(2026, 11, 13)) == date(2026, 9, 30) and quarter_end(date(2026, 2, 1)) == date(2025, 12, 31)
    assert table_date("TOP 20 SHAREHOLDERS\nas at 30.09.2026\n1 A 100,000 10.0%") == "2026-09-30"
    assert table_date("Twenty largest shareholders as at 31st March 2026") == "2026-03-31"


def test_parser_reads_heading_variants_and_public_holding():
    rows = "\n".join(f"{i:02d} Holder Number {i} (Pvt) Ltd {1000000 - i * 1000:,} {10 - i * 0.1:.2f}%" for i in range(1, 8))
    for head in ("TOP TWENTY SHARE HOLDERS", "Twenty largest ordinary shares holders as at 30th September 2026", "Major Shareholders"):
        assert len(parse_shareholders(f"intro\n{head}\nNAME NO. OF SHARES %\n{rows}")) == 7
    assert parse_shareholders("1 Revenue 5,000,000 12.5") == []          # no table heading, nothing read
    assert parse_public("Percentage held by Public 26.00% Number of Public Shareholders 5,969") == {"public_pct": 26.0, "public_holders": 5969}


def test_parser_skips_summary_lines_and_rejects_tables_over_100_percent():
    table = ("Top twenty major shareholders\nName Shares %\nMr. A.R. Pandithage 1,040,882 11.28%\nEmployee's Provident Fund 923,149 10.00%\n"
             "Hayleys PLC 875,291 9.48%\nA & G Investments Pvt Limited 667,395 7.23%\nMr. S.C. Algama 590,497 6.40%\n"
             "791,131,053 44.39%\nShares held by public as at 30.09.2026 1,234,567 30.10%\n")
    rows = parse_shareholders(table)
    assert [r["name"] for r in rows][:2] == ["Mr. A.R. Pandithage", "Employee's Provident Fund"] and len(rows) == 5   # total and public lines skipped
    two_tables = "Major Shareholders\n" + "\n".join(f"{i} Holder {i} (Pvt) Ltd 1,000,{i:03d} 30.00%" for i in range(1, 6))
    assert parse_shareholders(two_tables) == []      # 150% in total: not one company's register


def test_public_holder_count_wordings():
    assert parse_public("Percentage of shares held by the public 41.48% Total no. of shareholders who hold the public holding 15,178")["public_holders"] == 15178
    assert parse_public("The Public Holding of the Company was 41.48% comprising 15,178 shareholders")["public_holders"] == 15178
