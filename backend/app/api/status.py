from fastapi import APIRouter, Depends

from ..deps import current_user
from ..ingest.jobs import MIN_BARS, get_job
from ..models import Company, Price, User

router = APIRouter(tags=["status"])


@router.get("/status")
async def status(_: User = Depends(current_user)):
    counts = {d["_id"]: d["n"] for d in await Price.aggregate([{"$group": {"_id": "$symbol", "n": {"$sum": 1}}}]).to_list()}
    cos = await Company.find_all().to_list()
    q, plan, lv = await get_job("quotes"), await get_job("chart_plan"), await get_job("live")
    return {"companies": len(cos), "with_live_quote": sum(1 for c in cos if c.quote),
            "with_full_history": sum(1 for c in cos if counts.get(c.symbol, 0) >= MIN_BARS),
            "median_sessions": sorted(counts.values())[len(counts) // 2] if counts else 0,
            "last_quotes_run": q.last_run if q else None, "quotes_meta": q.meta if q else None,
            "chart_plan": plan.meta if plan else None, "live": lv.meta if lv else None}
