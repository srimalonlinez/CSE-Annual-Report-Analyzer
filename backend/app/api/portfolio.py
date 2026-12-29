"""A user's portfolio and price alerts.

GET/POST /portfolio, PUT/DELETE /portfolio/{id}        holdings, valued at the latest CSE prices
GET/POST /alerts, DELETE /alerts/{id}, POST /alerts/{id}/reset
Alerts are checked against the latest quote whenever the list is read (the app reads it every minute while open)."""
from datetime import datetime, timezone
from typing import Literal

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..analytics.market import KINDS, alert_hit, holdings_value
from ..deps import current_user
from ..models import Alert, Company, Holding, User

router = APIRouter(tags=["portfolio"])
MAX_HOLDINGS, MAX_ALERTS = 200, 100


class HoldingIn(BaseModel):
    symbol: str
    shares: float = Field(gt=0)
    avg_cost: float = Field(gt=0)
    note: str = Field("", max_length=200)


class AlertIn(BaseModel):
    symbol: str
    kind: Literal["above", "below", "up_pct", "down_pct"]
    target: float = Field(gt=0)


async def _company(symbol):
    co = await Company.find_one(Company.symbol == symbol)
    if not co:
        raise HTTPException(404, "Company not found")
    return co


async def _quotes(symbols):
    cos = await Company.find({"symbol": {"$in": list(set(symbols))}}).to_list()
    return {c.symbol: {"name": c.name, "sector": c.sector, "price": (c.quote or {}).get("price"), "prev": (c.quote or {}).get("prev"),
                       "change_pct": (c.quote or {}).get("change_pct")} for c in cos}


async def _mine(model, oid, user):
    doc = await model.get(PydanticObjectId(oid)) if PydanticObjectId.is_valid(oid) else None
    if not doc or doc.user_id != user.id:
        raise HTTPException(404, "Not found")
    return doc


@router.get("/portfolio")
async def portfolio(user: User = Depends(current_user)):
    hs = await Holding.find(Holding.user_id == user.id).to_list()
    rows, tot = holdings_value([{"id": str(h.id), "symbol": h.symbol, "shares": h.shares, "avg_cost": h.avg_cost, "note": h.note} for h in hs],
                               await _quotes([h.symbol for h in hs]))
    by_sector = {}
    for r in rows:
        if r["value"]:
            by_sector[r["sector"] or "Other"] = by_sector.get(r["sector"] or "Other", 0) + r["value"]
    return {"holdings": rows, "totals": tot, "sectors": [{"sector": k, "value": v} for k, v in sorted(by_sector.items(), key=lambda kv: -kv[1])]}


@router.post("/portfolio", status_code=201)
async def add_holding(body: HoldingIn, user: User = Depends(current_user)):
    await _company(body.symbol)
    if await Holding.find(Holding.user_id == user.id).count() >= MAX_HOLDINGS:
        raise HTTPException(403, f"Up to {MAX_HOLDINGS} holdings")
    h = await Holding(user_id=user.id, **body.model_dump()).insert()
    return {"id": str(h.id)}


@router.put("/portfolio/{oid}", status_code=204)
async def edit_holding(oid: str, body: HoldingIn, user: User = Depends(current_user)):
    h = await _mine(Holding, oid, user)
    await _company(body.symbol)
    h.symbol, h.shares, h.avg_cost, h.note = body.symbol, body.shares, body.avg_cost, body.note
    await h.save()


@router.delete("/portfolio/{oid}", status_code=204)
async def delete_holding(oid: str, user: User = Depends(current_user)):
    await (await _mine(Holding, oid, user)).delete()


@router.get("/alerts")
async def alerts(user: User = Depends(current_user)):
    al = await Alert.find(Alert.user_id == user.id).sort("-created_at").to_list()
    quotes = await _quotes([a.symbol for a in al])
    out = []
    for a in al:
        q = quotes.get(a.symbol) or {}
        if a.active and not a.triggered_at and alert_hit(a.kind, a.target, q):
            a.triggered_at, a.triggered_price = datetime.now(timezone.utc), q.get("price")
            await a.save()
        out.append({"id": str(a.id), "symbol": a.symbol, "name": q.get("name", a.symbol), "kind": a.kind, "kind_label": KINDS[a.kind],
                    "target": a.target, "price": q.get("price"), "change_pct": q.get("change_pct"),
                    "status": "triggered" if a.triggered_at else "watching" if a.active else "paused",
                    "triggered_at": a.triggered_at.isoformat() if a.triggered_at else None, "triggered_price": a.triggered_price,
                    "created_at": a.created_at.isoformat()})
    return {"alerts": out, "triggered": sum(o["status"] == "triggered" for o in out), "kinds": KINDS}


@router.post("/alerts", status_code=201)
async def add_alert(body: AlertIn, user: User = Depends(current_user)):
    await _company(body.symbol)
    if await Alert.find(Alert.user_id == user.id).count() >= MAX_ALERTS:
        raise HTTPException(403, f"Up to {MAX_ALERTS} alerts")
    a = await Alert(user_id=user.id, **body.model_dump()).insert()
    return {"id": str(a.id)}


@router.post("/alerts/{oid}/reset", status_code=204)
async def reset_alert(oid: str, user: User = Depends(current_user)):
    a = await _mine(Alert, oid, user)
    a.triggered_at, a.triggered_price, a.active = None, None, True
    await a.save()


@router.delete("/alerts/{oid}", status_code=204)
async def delete_alert(oid: str, user: User = Depends(current_user)):
    await (await _mine(Alert, oid, user)).delete()
