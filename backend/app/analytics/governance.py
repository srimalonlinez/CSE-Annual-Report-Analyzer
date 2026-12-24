"""Board and shareholder data: validation of imported records and the top-10 table the Info tab shows."""
TYPES = {"executive": "Executive", "non-executive": "Non-Executive", "independent": "Independent Non-Executive",
         "non-executive independent": "Independent Non-Executive", "independent non-executive": "Independent Non-Executive"}


def _num(v):
    try:
        x = float(str(v).replace(",", ""))
        return x if x == x and x >= 0 else None
    except (TypeError, ValueError):
        return None


def clean_record(rec: dict) -> dict:
    """Normalise one imported record. Raises ValueError for a record that cannot be used."""
    sym = str(rec.get("symbol", "")).strip()
    if not sym:
        raise ValueError("record has no symbol")
    dirs, seen = [], set()
    for d in rec.get("directors") or []:
        name = str(d.get("name", "")).strip()
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        t = str(d.get("type", "")).strip().lower()
        dirs.append({"name": name, "role": str(d.get("role", "")).strip() or "Director", "type": TYPES.get(t, str(d.get("type", "")).strip())})
    sh = []
    for s in rec.get("shareholders") or []:
        name, n = str(s.get("name", "")).strip(), _num(s.get("shares"))
        if name and n:
            sh.append({"name": name, "shares": n, "pct": _num(s.get("pct"))})
    if not dirs and not sh:
        raise ValueError(f"{sym}: no directors or shareholders")
    return {"symbol": sym, "source": str(rec.get("source", "manual")), "as_of": rec.get("as_of"), "directors": dirs, "shareholders": sh}


def top_holders(shareholders, shares_issued=None, n=10):
    """Largest n holders by shares. pct = the report's own figure when given, else shares / shares issued."""
    rows = sorted(shareholders, key=lambda s: -s["shares"])[:n]
    out = []
    for i, s in enumerate(rows, 1):
        pct = s.get("pct")
        if pct is None and shares_issued:
            pct = s["shares"] / shares_issued * 100
        out.append({"rank": i, "name": s["name"], "shares": s["shares"], "pct": pct})
    known = [r["pct"] for r in out if r["pct"] is not None]
    return {"holders": out, "top_pct": sum(known) if len(known) == len(out) and out else None}
