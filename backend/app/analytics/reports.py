"""Reads figures out of the text of company reports published on the CSE website. Pure functions, no I/O.

Statement layouts differ from company to company, so every extraction is checked (the balance sheet must
balance, profit cannot exceed revenue) and a report that fails a check is rejected instead of stored."""
import re
from datetime import date

MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september",
                                       "october", "november", "december"], 1)}
# Bump this whenever the parsers improve: reports that were rejected or skipped by an older version are retried
# automatically (no one has to run commands by hand after a deployment).
PARSER_VERSION = 2

NUM = re.compile(r"\(?-?\d[\d,]*(?:\.\d+)?\)?")

# label patterns, tried in order; the first line that starts with the label and carries a number wins
LABELS = {
    "revenue": [r"(total |net |gross )?revenue", r"turnover", r"(net |gross |total )?sales", r"gross written premium", r"gross income",
                r"total (operating )?income", r"net operating income", r"interest income"],
    "cogs": [r"cost of (sales|goods sold|revenue)"],
    "operating_income": [r"(profit|results?)( from)? operating activities", r"operating profit", r"profit from operations"],
    "finance_cost": [r"finance (costs?|expenses?)", r"interest expenses?"],
    "pbt": [r"profit (/ \(loss\) )?before (income )?tax", r"profit before taxation", r"\(?loss\)? ?/? ?profit before tax"],
    "tax": [r"income tax( expenses?)?", r"taxation", r"tax expenses?"],
    "net_income": [r"profit (/ \(loss\) )?(for the (year|period|quarter)|after tax)", r"net profit", r"profit for the (year|period)"],
    "eps": [r"(basic )?earnings per share", r"basic eps"],
    "depreciation": [r"depreciation( and amortisation| and amortization)?"],
    "total_assets": [r"total assets"],
    "current_assets": [r"total current assets"],
    "total_liabilities": [r"total liabilities"],
    "current_liabilities": [r"total current liabilities"],
    "equity": [r"total equity", r"equity attributable to (equity )?(holders|owners|shareholders)[^0-9]*", r"total shareholders'? ?(funds|equity)"],
    "minority_interest": [r"non[- ]controlling interests?"],
    "cash": [r"cash and (cash )?equivalents( at the end of the (year|period))?", r"cash and bank balances"],
    "cfo": [r"net cash (flows? )?(generated from|from|used in|\(used in\)|generated|provided by)[^0-9]*operating activities"],
    "cfi": [r"net cash (flows? )?(generated from|from|used in|\(used in\)|generated)[^0-9]*investing activities"],
    "cff": [r"net cash (flows? )?(generated from|from|used in|\(used in\)|generated)[^0-9]*financing activities"],
    "capex": [r"(purchase|acquisition) of (property,? plant (and|&) equipment|ppe|fixed assets)"],
}
DEBT = [r"(interest[- ]bearing )?(loans and )?borrowings", r"bank (loans|borrowings|overdrafts?)", r"lease liabilit"]
BORROW_SKIP = re.compile(r"(repayment|proceeds|net (cash|change)|interest paid|finance cost)", re.I)


def to_number(tok):
    t = tok.strip()
    neg = t.startswith("(") and t.endswith(")") or t.startswith("-")
    t = t.strip("()-").replace(",", "")
    try:
        v = float(t)
    except ValueError:
        return None
    return -v if neg else v


def numbers(s):
    return [v for v in (to_number(m.group()) for m in NUM.finditer(s)) if v is not None]


def unit_factor(text):
    head = text[:6000].lower()
    if re.search(r"(rs|lkr|rupees)\.? ?(in )?(millions|mn|m)\b|in (rs\.? )?millions", head):
        return 1e6
    if re.search(r"'000|’000|000s|rs\.? ?000|in thousands|thousands", head):
        return 1e3
    return 1.0


def _label_value(lines, pats, lo_idx=0):
    """First number on the first line that begins with one of the labels (note references like '12' are skipped
    when the line has more numbers than columns)."""
    for pat in pats:
        rx = re.compile(r"^\s*(?:[\d.]+\s+)?" + pat + r"\b", re.I)
        for i in range(lo_idx, len(lines)):
            ln = lines[i]
            m = rx.match(ln)
            if not m:
                continue
            nums = numbers(ln[m.end():])
            if not nums:
                continue
            if len(nums) >= 3 and nums[0] == int(nums[0]) and 0 < nums[0] <= 60 and "," not in ln[m.end():].split()[0]:
                nums = nums[1:]  # leading note reference ("Revenue  4  5,000,000  4,200,000")
            return nums[0], i
    return None, None


def detect_period(text):
    """-> (end_date_iso, kind) with kind 'annual' (full year) or 'quarterly' (3 months), or (None, None)."""
    head = text[:8000]
    pat = re.compile(r"(year|twelve months|12 months|three months|3 months|quarter|nine months|9 months|six months|6 months|period)"
                     r"[^.\n]{0,40}?ended\s+(\d{1,2})(?:st|nd|rd|th)?[\s.\-/]+([A-Za-z]+|\d{1,2})[\s.\-/,]+(\d{4})", re.I)
    for m in pat.finditer(head):
        word, d, mo, y = m.group(1).lower(), int(m.group(2)), m.group(3), int(m.group(4))
        mon = MONTHS.get(mo.lower()) if not mo.isdigit() else int(mo)
        if not mon or not 1 <= mon <= 12:
            continue
        try:
            end = date(y, mon, d)
        except ValueError:
            continue
        kind = "annual" if word in ("year", "twelve months", "12 months") else "quarterly" if word in ("three months", "3 months", "quarter") else None
        if kind:
            return end.isoformat(), kind
    return None, None


def check_period(p):
    """Reasons a parsed period cannot be trusted (empty list = passes)."""
    issues, g = [], p.get
    if not g("revenue") or g("revenue") <= 0:
        issues.append("no revenue found")
    if g("revenue") and g("net_income") is not None and abs(g("net_income")) > abs(g("revenue")) * 1.5:
        issues.append("net income is larger than revenue")
    ta, tl, eq = g("total_assets"), g("total_liabilities"), g("equity")
    if ta and tl is not None and eq is not None:
        mi = g("minority_interest") or 0
        if abs(ta - (tl + eq + (mi if abs(ta - (tl + eq)) > abs(ta - (tl + eq + mi)) else 0))) > .03 * ta:
            issues.append("balance sheet does not balance")
    if ta is not None and ta <= 0:
        issues.append("total assets not positive")
    if g("current_assets") and ta and g("current_assets") > ta * 1.001:
        issues.append("current assets exceed total assets")
    return issues


def normalize_period(p):
    """Sign and sanity rules for one period of statements, in place. Idempotent, so it is applied both when a report
    is parsed and when stored statements are read (fixing periods stored by older parser versions and manual imports).
    - Costs are stored as positive numbers (README format; the UI negates them). Reports print them in brackets,
      which read as negative.
    - Tax can be a credit, so its sign comes from PBT - net income when that matches the figure read.
    - Borrowings can never exceed total liabilities: a larger sum means lines were double-counted, so it is dropped."""
    for f in ("cogs", "finance_cost", "depreciation", "opex"):
        if p.get(f) is not None:
            p[f] = abs(p[f])
    if p.get("tax") is not None:
        pbt, ni = p.get("pbt"), p.get("net_income")
        implied = pbt - ni if pbt is not None and ni is not None else None
        p["tax"] = implied if implied is not None and abs(abs(implied) - abs(p["tax"])) <= .01 * max(abs(pbt), 1) else abs(p["tax"])
    if p.get("debt") and p.get("total_liabilities") and p["debt"] > p["total_liabilities"] * 1.001:
        p["debt"] = None
    return p


def parse_statements(text):
    """Report text -> {'period': {...}, 'kind': 'annual'|'quarterly', 'issues': [...]} or None when no period is found."""
    end, kind = detect_period(text)
    if not end:
        return None
    k = unit_factor(text)
    lines = [ln.rstrip() for ln in text.splitlines()]
    p = {"end": end}
    for field, pats in LABELS.items():
        v, _ = _label_value(lines, pats)
        if v is not None:
            p[field] = v if field == "eps" else v * k
    debt = 0.0
    for ln in lines:
        s = ln.strip()
        if BORROW_SKIP.search(s):
            continue
        for pat in DEBT:
            m = re.match(r"^(?:[\d.]+\s+)?" + pat + r"\b[^0-9(\-]*", s, re.I)
            if m:
                n = numbers(s[m.end():])
                if n and n[0] > 0:
                    debt += n[0] * k
                break
    if debt:
        p["debt"] = debt
    if p.get("capex") is not None:
        p["capex"] = abs(p["capex"])
    if p.get("cfi") is None and p.get("capex"):
        p["cfi"] = -p["capex"]
    if p.get("total_liabilities") is None and p.get("total_assets") and p.get("equity"):
        p["total_liabilities"] = p["total_assets"] - p["equity"] - (p.get("minority_interest") or 0)
    normalize_period(p)
    y = int(end[:4])
    p["label"] = f"FY{y % 100:02d}" if kind == "annual" else date.fromisoformat(end).strftime("%b %Y")
    return {"period": p, "kind": kind, "issues": check_period(p)}


SH_ROW = re.compile(r"^\s*(?:(\d{1,2})[.)]?\s+)?(.+?)\s+([\d,]{4,}(?:\.\d+)?)\s+(\d{1,3}\.\d{1,4})\s*%?(?:\s|$)")   # rank optional
# Lines inside or next to the table that are not holders: totals, share classes, holding-size bands, public-holding lines,
# and statement items that happen to sit after the heading.
SH_SKIP = re.compile(r"^[\d,.\s%*()-]+$|^(total|others?|sub\s*total|balance|no\.?\s+of)\b|\b(shares?\s+held|held\s+by|public|"
                     r"voting|ordinary\s+shares|class|income|assets?|liabilit\w*|deposits?|due\s+to|revenue|profit|within|over\s+[\d,]+|"
                     r"number\s+of|market\s+price|resident|institutions?|individuals?|category|top\s+\d+|shares?$)\b", re.I)
# Headings CSE reports use for the table: "Twenty largest shareholders", "TOP 20 SHAREHOLDERS", "Top Twenty Share Holders",
# "Top Share Holders", "Major Shareholders", "Major Shareholdings", "Name of Voting Shareholder".
SH_HEAD = re.compile(r"(?:twenty[\s-]five|twenty|\d{2})\s+(?:largest|major)\b|top\s+(?:\d{2}|twenty)\b|share\s*holders?\s+information|top\s+share\s*holders|largest\s+(?:ordinary\s+)?share\s*holders|"
                     r"major\s+share\s*holders|major\s+shareholdings|name\s+of\s+(?:voting\s+)?share\s*holders?\b", re.I)


def _sh_rows(chunk):
    """The first run of table rows after a heading; the table ends after a few lines that are not rows."""
    out, names, ranks, gap = [], set(), [], 0
    for ln in chunk.splitlines():
        m, ok = SH_ROW.match(ln), False
        if m:
            name, shares, pct = re.sub(r"\s+", " ", m.group(2)).strip(" .-*"), to_number(m.group(3)), float(m.group(4))
            rank = int(m.group(1)) if m.group(1) else None
            ok = (shares and 0 < pct < 100 and len(name) >= 3 and not name[0].isdigit() and not SH_SKIP.search(name)
                  and name.lower() not in names and (rank is None or ((not ranks or rank > ranks[-1]) and rank <= 30)))
            if ok:
                names.add(name.lower())
                if rank is not None:
                    ranks.append(rank)
                out.append({"name": name, "shares": shares, "pct": pct})
        if ok:
            gap = 0
        elif out:
            gap += 1
            if gap > 6:
                break
    return out


def parse_shareholders(text):
    """Rows of the largest-shareholders table: rank, name, shares, percent. Every heading found is tried and the one with
    the most rows wins (a heading can also appear in narrative text). Returns [] when absent."""
    best = []
    for m in SH_HEAD.finditer(text or ""):
        rows = _sh_rows(text[m.start():m.start() + 9000])
        if sum(r["pct"] for r in rows) > 100.5:   # two tables run together, or lines that are not holders: unusable
            continue
        if len(rows) > len(best):
            best = rows
    best.sort(key=lambda r: -r["shares"])
    return best[:20]


def parse_public(text):
    """Public holding disclosed with the shareholder table: {'public_pct': 26.0, 'public_holders': 5969} (either may be None)."""
    t = text or ""
    m = re.search(r"(?:held\s+by\s+(?:the\s+)?public|public\s+(?:share\s*)?holding)[^\d%]{0,60}?(\d{1,3}(?:\.\d{1,4})?)\s*%", t, re.I)
    n = (re.search(r"(?:number|no\.?)\s+of\s+public\s+share\s*holders[^\d]{0,40}?([\d,]{1,9})", t, re.I)
         or re.search(r"(?:number|no\.?)\s+of\s+share\s*holders\s+(?:who\s+hold|holding|representing)\s+the\s+public\s+holding[^\d]{0,20}?([\d,]{1,9})", t, re.I)
         or re.search(r"public\s+holding[^\n]{0,80}?comprising\s+(?:of\s+)?([\d,]{1,9})\s+share\s*holders", t, re.I))
    pct = float(m.group(1)) if m and float(m.group(1)) <= 100 else None
    holders = int(n.group(1).replace(",", "")) if n and n.group(1).replace(",", "").isdigit() else None
    return {"public_pct": pct, "public_holders": holders}


DIV = re.compile(r"((?:first (?:and|&) final|interim|final|special|second interim|third interim)\s+)?(?:cash\s+)?dividends?[^.\n]{0,60}?"
                 r"(?:rs\.?|lkr|rupees)\s*(\d+(?:\.\d{1,4})?)\s*(?:per|/)\s*(?:ordinary\s+)?share", re.I)


def parse_dividends(text):
    """Dividend per share mentions in report text: [{'dps': 0.25, 'kind': 'interim'}]. Duplicates removed."""
    out, seen = [], set()
    for m in DIV.finditer(text):
        dps = float(m.group(2))
        kind = (m.group(1) or "").strip().lower() or "dividend"
        if 0 < dps < 10000 and (dps, kind) not in seen:
            seen.add((dps, kind))
            out.append({"dps": dps, "kind": kind})
    return out


def dps_from_text(s):
    m = re.search(r"(?:rs\.?|lkr)?\s*(\d+(?:\.\d{1,4})?)\s*(?:per|/)\s*(?:ordinary\s+)?share", s or "", re.I)
    return float(m.group(1)) if m else None


def norm_name(s):
    s = re.sub(r"[^a-z0-9 ]", " ", (s or "").lower())
    s = re.sub(r"\b(plc|limited|ltd|pvt|private|company|the|and|&)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def match_company(hay, companies):
    """Which company a report listing belongs to, by (longest) company name found in the listing text. -> symbol or None."""
    h = " " + norm_name(hay) + " "
    best = None
    for sym, name in companies:
        n = norm_name(name)
        if len(n) >= 4 and f" {n} " in h and (best is None or len(n) > best[1]):
            best = (sym, len(n))
    return best[0] if best else None


def name_on_first_pages(text, name):
    """The company's name appears near the start of the report. The CSE listing already ties each file to a company, so this
    is only a safeguard: the whole name, or most of its words (reports abbreviate 'Merchant Bank of Sri Lanka & Finance')."""
    n = norm_name(name)
    if not n:
        return False
    head = norm_name(text[:15000])
    if n in head:
        return True
    words = [w for w in n.split() if len(w) > 2]
    return len(words) >= 3 and sum(w in head.split() for w in words) / len(words) >= 0.6


def parse_directors(raw):
    """companyProfile -> [{'name', 'role', 'type'}] from infoCompanyDirector.
    The CSE puts the role in brackets after the first name, e.g. firstName "S.D. (Non-Executive Director)", lastName "Perera"."""
    rows = raw.get("infoCompanyDirector") if isinstance(raw, dict) else None
    out = []
    for r in rows or []:
        first, last = str(r.get("firstName") or "").strip(), str(r.get("lastName") or "").strip()
        m = re.search(r"\(([^)]*)\)", first)
        desc = m.group(1) if m else ""
        first = re.sub(r"\([^)]*\)", " ", first)
        name = re.sub(r"\s+", " ", f"{first} {last}").strip()
        if not name:
            continue
        extra = re.sub(r"<[^>]+>", " ", str(r.get("description") or ""))
        desc = re.sub(r"\s+", " ", f"{desc} {extra}").strip()
        low = desc.lower()
        typ = ("Independent Non-Executive" if "independent" in low and "non-independent" not in low and "non independent" not in low
               else "Non-Executive" if "non-executive" in low or "non executive" in low
               else "Executive" if "executive" in low or "managing director" in low or "chief executive" in low else "")
        detail = re.search(r"director\s*-\s*([^/()]+)$", desc, re.I)
        role = ("Chairman" if "chairman" in low or "chairperson" in low else "Managing Director" if "managing director" in low
                else "Chief Executive Officer" if "chief executive" in low
                else f"Director - {detail.group(1).strip()}" if detail else "Director")
        out.append({"name": name, "role": role, "type": typ})
    return out


_MON = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}


def to_iso(v):
    """CSE dates come as epoch milliseconds, ISO strings or '24 Dec 2026'. -> 'YYYY-MM-DD' or None."""
    if v in (None, ""):
        return None
    if isinstance(v, (int, float)) and v > 1e9:
        from datetime import datetime, timedelta, timezone
        return (datetime.fromtimestamp(v / 1000, timezone.utc) + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")
    t = str(v).strip()
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", t)
    if m:
        return m.group(0)
    m = re.match(r"(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})", t)
    if m and m.group(2).lower() in _MON:
        return f"{m.group(3)}-{_MON[m.group(2).lower()]:02d}-{int(m.group(1)):02d}"
    return None


FIN_YES = ("financial statement", "interim", "quarter", "annual report", "audited")
FIN_NO = ("trust deed", "prospectus", "articles of association", "memorandum", "circular", "debenture")


def is_financial_report(text):
    """Is this listing row (its fileText) a financial statement / annual report rather than a deed or prospectus?"""
    t = (text or "").lower()
    return any(k in t for k in FIN_YES) and not any(k in t for k in FIN_NO)


def symbol_for(row_symbol, row_name, companies):
    """Match a CSE listing row to our symbol. The feed gives short symbols ('AAF'); ours are 'AAF.N0000'.
    Ordinary shares (.N) win over other classes; falls back to the company name."""
    pre = str(row_symbol or "").split(".")[0].strip().upper()
    if pre:
        c = [s for s, _ in companies if s.split(".")[0].upper() == pre]
        if c:
            return sorted(c, key=lambda s: (".N" not in s.upper(), s))[0]
    return match_company(row_name or "", companies)




def already_done(status, ver, retry=False):
    """Should a report we have logged before be left alone? Good extractions always; failures only until the parser improves."""
    if status == "ok":
        return True
    return (not retry) and (ver or 0) >= PARSER_VERSION
