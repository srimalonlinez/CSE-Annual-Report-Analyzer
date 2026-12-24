from fastapi import APIRouter, Depends, HTTPException

from ..core.config import PLAN_LIMITS
from ..deps import current_user
from ..models import Company, User, Watch

router = APIRouter(prefix="/watchlist", tags=["watchlist"])


@router.get("")
async def get_watchlist(user: User = Depends(current_user)):
    items = await Watch.find(Watch.user_id == user.id).to_list()
    return {"symbols": [w.symbol for w in items], "limit": PLAN_LIMITS[user.plan]["watchlist"]}


@router.put("/{symbol}", status_code=204)
async def add(symbol: str, user: User = Depends(current_user)):
    if not await Company.find_one(Company.symbol == symbol):
        raise HTTPException(404, "Company not found")
    if await Watch.find_one(Watch.user_id == user.id, Watch.symbol == symbol):
        return
    if await Watch.find(Watch.user_id == user.id).count() >= PLAN_LIMITS[user.plan]["watchlist"]:
        raise HTTPException(403, f"The {user.plan} plan allows {PLAN_LIMITS[user.plan]['watchlist']} watchlist items. Upgrade to add more")
    await Watch(user_id=user.id, symbol=symbol).insert()


@router.delete("/{symbol}", status_code=204)
async def remove(symbol: str, user: User = Depends(current_user)):
    w = await Watch.find_one(Watch.user_id == user.id, Watch.symbol == symbol)
    if w:
        await w.delete()
