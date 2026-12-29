"""Ownership and control: who owns each company, how holdings move between quarters, and which listed companies own
stakes in other listed companies. Pure functions, no I/O.

Input is the "twenty largest shareholders" table that CSE quarterly reports publish, one snapshot per company per date.
Names in that table are messy:
  * margin and custody accounts put the real (beneficial) owner after the broker or bank:
    "SAMPATH BANK PLC/MR. A. SITHAMPALAM", "BANK OF CEYLON A/C NDB WEALTH GROWTH FUND", "DEUTSCHE BANK AG-NATIONAL EQUITY FUND"
  * the same holder is spelled differently from report to report: "MR WNS CANAGARATNA" / "Mr W.N S.Canagaratna"
so every holder is reduced to a beneficial owner and a spelling-proof key before anything is compared."""
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from .reports import SH_HEAD

STALE_DAYS = 548            # snapshots older than ~18 months are left out of the ownership map
CONTROL, INFLUENCE = 50.0, 20.0   # accounting thresholds: subsidiary over 50%, associate from 20%
COLOMBO = timezone(timedelta(hours=5, minutes=30))

TYPES = {
    "listed": "Listed company", "company": "Private company", "fund": "Fund", "state": "State fund",
    "institution": "Financial institution", "individual": "Individual", "nominee": "Nominee / custody", "other": "Other",
}
_TITLES = re.compile(r"\b(mr|mrs|ms|miss|dr|prof|rev|hon|eng|messrs|m/s|ven)\b\.?", re.I)
_SUFFIX = {"pvt", "private", "plc", "limited", "ltd", "company", "co", "the", "and", "inc", "llc", "pte", "corporation", "corp"}
_AC = re.compile(r"\s*\bA\s*/\s*C\.?\b\s*(?:NO\.?\s*\d+\s*)?", re.I)
_CUSTODIAN = re.compile(r"\b(bank|banking|ag|nominees?|custod\w*|trustees?|assurance|insurance|securities)\b", re.I)
_STATE = re.compile(r"employees'?\s*provident\s*fund|employees'?\s*trust\s*fund|national\s+savings\s+bank|\bepf\b|\betf\b", re.I)
_FUND = re.compile(r"\b(fund|unit\s+trust|pension|provident|gratuity|superannuation|retirement|life\s+fund)\b", re.I)
_INSTITUTION = re.compile(r"\b(bank|banking|assurance|insurance|finance|leasing|securities|nominees?|custod\w*)\b", re.I)
_COMPANY = re.compile(r"\b(pvt|private|limited|ltd|plc|holdings?|investments?|company|corporation|enterprises?|group|ventures?|"
                      r"trading|industries|ag|inc|llc|pte|sdn|bhd|berhad|gmbh|s\.?a\.?|n\.?v\.?|b\.?v\.?|corp|lp|llp|fze|fzco|brewery|plantations?)\b", re.I)
_PERSON = re.compile(r"^\s*(?:(?:mr|mrs|ms|miss|dr|prof|rev|hon|eng|ven)\b\.?|(?:[A-Z]\.\s*){1,5}[A-Za-z]|(?:[A-Z]\s){1,4}[A-Za-z]{3,})", re.I)


def holder_key(name):
    """Spelling-proof identity: lower case, titles, punctuation, spaces and company suffixes removed.
    'J.B. Cocoshell (Pvt) Ltd' and 'J.B. COCOSHELL (PVT) LTD' -> 'jbcocoshell'."""
    s = re.sub(r"[()]", " ", (name or "").lower())
    s = _TITLES.sub(" ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return "".join(w for w in s.split() if w not in _SUFFIX)


def split_account(name):
    """-> (beneficial owner, custodian or None). The custodian is the bank or broker that holds the shares for someone."""
    raw = re.sub(r"\s+", " ", (name or "").strip())
    if _AC.search(raw):
        left, right = _AC.split(raw, maxsplit=1)
        right = right.strip(" ()-.")
        if right:
            return right, left.strip(" -/") or None
        return left.strip(" -/"), None
    if "/" in raw:
        left, right = raw.split("/", 1)
        if left.strip() and right.strip():
            return right.strip(" ()-."), left.strip()
    m = re.match(r"^(.*?\S)\s*-\s*(\S.*)$", raw)
    if m and _CUSTODIAN.search(m.group(1)) and len(m.group(2)) > 3:
        return m.group(2).strip(" ()."), m.group(1).strip()
    return raw, None


def classify(beneficial, custodian=None, listed=None):
    """-> (type, listed symbol or None). listed: {holder_key(company name): symbol}."""
    sym = (listed or {}).get(holder_key(beneficial))
    if sym:
        return "listed", sym
    if _STATE.search(beneficial):
        return "state", None
    if _FUND.search(beneficial):
        return "fund", None
    if re.search(r"\bnominees?\b", beneficial, re.I) or (re.search(r"\b(account|a/c)\b", beneficial, re.I) and not custodian):
        return "nominee", None
    if _INSTITUTION.search(beneficial):
        return "institution", None
    if _COMPANY.search(beneficial):
        return "company", None
    if _PERSON.search(beneficial):
        return "individual", None
    return "other", None


def listed_index(companies):
    """companies: [(symbol, name)] -> {holder_key(name): symbol}, preferring ordinary voting shares (.N0000)."""
    out = {}
    for sym, name in sorted(companies, key=lambda c: (not c[0].endswith(".N0000"), c[0])):
        out.setdefault(holder_key(name), sym)
    return out


def owners(holders, listed=None, shares_issued=None):
    """One row per beneficial owner, adding up every account they hold through, largest first.
    holders: [{name, shares, pct?}] from one snapshot."""
    by = {}
    for h in holders:
        ben, cust = split_account(h["name"])
        key = holder_key(ben) or holder_key(h["name"])
        pct = h.get("pct")
        if pct is None and shares_issued:
            pct = h["shares"] / shares_issued * 100
        row = by.get(key)
        if row is None:
            kind, sym = classify(ben, cust, listed)
            row = by[key] = {"key": key, "name": ben, "type": kind, "type_label": TYPES[kind], "symbol": sym,
                             "shares": 0.0, "pct": 0.0, "pct_known": True, "accounts": []}
        row["shares"] += h["shares"]
        if pct is None:
            row["pct_known"] = False
        else:
            row["pct"] += pct
        row["accounts"].append({"name": h["name"], "custodian": cust, "shares": h["shares"], "pct": pct})
    out = sorted(by.values(), key=lambda r: -r["shares"])
    for r in out:
        if not r.pop("pct_known"):
            r["pct"] = None
        r["via"] = sorted({a["custodian"] for a in r["accounts"] if a["custodian"]})
    return out


def mix(rows):
    """Share held by each holder type, plus what is left outside the largest holders."""
    tot = defaultdict(float)
    for r in rows:
        if r["pct"] is not None:
            tot[r["type"]] += r["pct"]
    known = sum(tot.values())
    parts = [{"type": t, "label": TYPES[t], "pct": round(v, 4)} for t, v in sorted(tot.items(), key=lambda kv: -kv[1])]
    if 0 < known <= 100:
        parts.append({"type": "rest", "label": "Outside the largest holders", "pct": round(100 - known, 4)})
    return parts


def relation(pct):
    if pct is None:
        return "Stake"
    return "Controls (over 50%)" if pct > CONTROL else "Significant influence (20–50%)" if pct >= INFLUENCE else "Investment (under 20%)"


def movements(before, after, tol=0.01):
    """Compare two owner lists (from owners()). Movement is judged on % held, so bonus issues and splits, which change
    share counts for everyone, do not show up as buying. A holder missing from the newer list has left the largest
    holders, which does not necessarily mean they sold everything."""
    b, a = {r["key"]: r for r in before}, {r["key"]: r for r in after}
    rows = []
    for key in list(a) + [k for k in b if k not in a]:
        x, y = b.get(key), a.get(key)
        bp, ap = (x or {}).get("pct"), (y or {}).get("pct")
        if x is None:
            status = "new"
        elif y is None:
            status = "left"
        elif bp is None or ap is None:
            status = "same"
        else:
            status = "up" if ap - bp > tol else "down" if bp - ap > tol else "same"
        ref = y or x
        rows.append({"key": key, "name": ref["name"], "type": ref["type"], "type_label": ref["type_label"], "symbol": ref["symbol"],
                     "status": status, "pct_before": bp, "pct_after": ap,
                     "change_pp": None if bp is None or ap is None else ap - bp,
                     "shares_before": (x or {}).get("shares"), "shares_after": (y or {}).get("shares")})
    order = {"new": 0, "up": 1, "down": 2, "left": 3, "same": 4}
    rows.sort(key=lambda r: (order[r["status"]], -abs(r["change_pp"] or 0), -(r["pct_after"] or r["pct_before"] or 0)))
    known = lambda rs: sum(r["pct"] for r in rs if r["pct"] is not None)  # noqa: E731
    by_type = defaultdict(float)
    for r in after:
        by_type[r["type"]] += r["pct"] or 0
    for r in before:
        by_type[r["type"]] -= r["pct"] or 0
    summary = {"new": sum(r["status"] == "new" for r in rows), "left": sum(r["status"] == "left" for r in rows),
               "up": sum(r["status"] == "up" for r in rows), "down": sum(r["status"] == "down" for r in rows),
               "top_before": known(before), "top_after": known(after),
               "by_type": [{"type": t, "label": TYPES[t], "change_pp": v} for t, v in sorted(by_type.items(), key=lambda kv: -abs(kv[1])) if abs(v) > tol]}
    return rows, summary


def timeline(snaps, top=6):
    """snaps: [(as_of, owners)] oldest first -> % held over time by the largest owners in the newest snapshot."""
    if not snaps:
        return {"dates": [], "series": []}
    latest = [r for r in snaps[-1][1] if r["pct"] is not None][:top]
    series = []
    for r in latest:
        vals = []
        for _, rows in snaps:
            hit = next((x for x in rows if x["key"] == r["key"]), None)
            vals.append(None if hit is None else hit["pct"])
        series.append({"key": r["key"], "name": r["name"], "type": r["type"], "values": vals})
    return {"dates": [d for d, _ in snaps], "series": series}


def fresh(as_of, today):
    try:
        return (today - date.fromisoformat(as_of[:10])).days <= STALE_DAYS
    except (TypeError, ValueError):
        return False


def stake_edges(latest):
    """latest: {symbol: (as_of, owners)} -> [{parent, child, pct, as_of}] for every listed company found among another
    listed company's largest holders (a company appearing in its own list, e.g. treasury shares, is ignored)."""
    edges = []
    for child, (as_of, rows) in latest.items():
        for r in rows:
            if r["type"] == "listed" and r["symbol"] and r["symbol"] != child:
                edges.append({"parent": r["symbol"], "child": child, "pct": r["pct"], "as_of": as_of})
    return edges


def ultimate_parent(symbol, edges, threshold=CONTROL):
    """Follow the largest listed holder above `threshold` upwards. -> [symbol, parent, grandparent, ...]."""
    up = defaultdict(list)
    for e in edges:
        if e["pct"] is not None and e["pct"] > threshold:
            up[e["child"]].append(e)
    chain, seen = [symbol], {symbol}
    while up.get(chain[-1]):
        nxt = max(up[chain[-1]], key=lambda e: e["pct"])["parent"]
        if nxt in seen:   # cross-holding loop
            break
        chain.append(nxt)
        seen.add(nxt)
    return chain


def group_of(symbol, edges, threshold=INFLUENCE):
    """Companies linked to `symbol` through stakes of at least `threshold` in either direction (the corporate group)."""
    adj = defaultdict(set)
    for e in edges:
        if e["pct"] is not None and e["pct"] >= threshold:
            adj[e["parent"]].add(e["child"])
            adj[e["child"]].add(e["parent"])
    seen, todo = {symbol}, [symbol]
    while todo:
        for n in adj[todo.pop()]:
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return seen


def look_through(symbol, edges, mcap):
    """Market value of the stakes `symbol` holds in other listed companies (stake % x their market value).
    mcap: {symbol: market value}. -> (children rows, total value)."""
    kids = []
    for e in edges:
        if e["parent"] == symbol:
            m = mcap.get(e["child"])
            kids.append({**e, "value": None if m is None or e["pct"] is None else e["pct"] / 100 * m, "relation": relation(e["pct"])})
    kids.sort(key=lambda k: -(k["value"] or 0))
    return kids, sum(k["value"] or 0 for k in kids)


def discount(own_mcap, lt_value):
    """Holding-company discount: how far the company's own market value sits below the value of its listed stakes.
    Positive = discount, negative = premium. None when there are no listed stakes."""
    if not lt_value or own_mcap is None:
        return None
    return (1 - own_mcap / lt_value) * 100


def listing_date(manual_ms, path=None):
    """The CSE listing's manualDate is the report's period end (midnight Sri Lanka time, in ms). Used as the snapshot's
    date when plausible: not in the future, not before 2000, and not long after the file was uploaded."""
    if not manual_ms:
        return None
    try:
        d = datetime.fromtimestamp(manual_ms / 1000, tz=COLOMBO).date()
    except (OverflowError, OSError, ValueError, TypeError):
        return None
    if d.year < 2000 or d > datetime.now(COLOMBO).date():
        return None
    m = re.search(r"_(\d{13})\.pdf$", path or "")
    if m:
        up = datetime.fromtimestamp(int(m.group(1)) / 1000, tz=COLOMBO).date()
        if not -10 <= (up - d).days <= 400:
            return None
    return d.isoformat()


_MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
_ASAT = re.compile(r"as\s+(?:at|on)\s+(\d{1,2})(?:st|nd|rd|th)?[\s.\-/]+([A-Za-z]{3,9}|\d{1,2})[\s.\-/,]+(\d{4})", re.I)


def table_date(text):
    """'as at 30th September 2026' near the largest-shareholders heading. -> ISO date or None."""
    head = SH_HEAD.search(text or "")
    if not head:
        return None
    i = head.start()
    for m in _ASAT.finditer(text[max(0, i - 600): i + 600]):
        d, mo, y = int(m.group(1)), m.group(2), int(m.group(3))
        mon = int(mo) if mo.isdigit() else _MONTHS.get(mo[:3].lower())
        try:
            return date(y, mon, d).isoformat() if mon else None
        except ValueError:
            continue
    return None


def quarter_end(d):
    """The last quarter end (31 Mar, 30 Jun, 30 Sep, 31 Dec) on or before date d."""
    for m, dd in ((12, 31), (9, 30), (6, 30), (3, 31)):
        q = date(d.year, m, dd)
        if q <= d:
            return q
    return date(d.year - 1, 12, 31)
