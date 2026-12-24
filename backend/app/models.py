from datetime import datetime, timezone

from beanie import Document, Indexed, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel


def _now():
    return datetime.now(timezone.utc)


class User(Document):
    email: Indexed(str, unique=True)
    password_hash: str
    plan: str = "free"          # free | investor | pro
    role: str = "user"          # user | admin
    tenant_id: str | None = None  # reserved for broker white-label later
    created_at: datetime = Field(default_factory=_now)

    class Settings:
        name = "users"


class Company(Document):
    symbol: Indexed(str, unique=True)
    name: str
    sector: Indexed(str)
    shares_m: float | None = None
    eps: float | None = None
    data_source: str = "none"  # none | cse
    quote: dict | None = None   # latest normalized CSE quote
    quote_at: datetime | None = None
    stock_id: int | None = None          # CSE internal id (needed for history endpoints)
    hist_tried_at: datetime | None = None

    class Settings:
        name = "companies"


class Price(Document):
    """Raw (unadjusted) daily bars. Corporate-action adjustment is applied on read."""
    symbol: str
    date: datetime
    c: float
    h: float
    l: float
    v: int

    class Settings:
        name = "prices"
        indexes = [IndexModel([("symbol", 1), ("date", 1)], unique=True)]


class Watch(Document):
    user_id: PydanticObjectId
    symbol: str

    class Settings:
        name = "watchlist"
        indexes = [IndexModel([("user_id", 1), ("symbol", 1)], unique=True)]


class Financials(Document):
    """Statements per company. Values in LKR (full units). source: manual | extracted (parsed from CSE disclosures)."""
    symbol: Indexed(str, unique=True)
    source: str = "manual"
    currency: str = "LKR"
    updated_at: datetime = Field(default_factory=_now)
    annual: list[dict] = Field(default_factory=list)
    quarterly: list[dict] = Field(default_factory=list)
    dividends: list[dict] = Field(default_factory=list)

    class Settings:
        name = "financials"


class Governance(Document):
    """Board of directors and the largest shareholders, from the company's annual report (source: annual_report | manual)."""
    symbol: Indexed(str, unique=True)
    source: str = "manual"
    as_of: str | None = None            # date of the report or share register, free text
    updated_at: datetime = Field(default_factory=_now)
    directors: list[dict] = Field(default_factory=list)      # {name, role, type}
    shareholders: list[dict] = Field(default_factory=list)   # {name, shares, pct?}

    class Settings:
        name = "governance"


class ReportLog(Document):
    """One line per CSE report file we looked at, so each is processed once (status ok | rejected | skipped)."""
    path: Indexed(str, unique=True)
    symbol: str | None = None
    status: str
    note: str = ""
    ver: int = 0                         # parser version that produced this status
    at: datetime = Field(default_factory=_now)

    class Settings:
        name = "report_log"


class Job(Document):
    """Lease + state for background jobs, so several API instances never run the same job twice."""
    name: Indexed(str, unique=True)
    locked_until: datetime | None = None
    last_run: datetime | None = None      # last SUCCESSFUL run (UTC)
    meta: dict = Field(default_factory=dict)

    class Settings:
        name = "jobs"


ALL_MODELS = [User, Company, Price, Watch, Job, Financials, Governance, ReportLog]
