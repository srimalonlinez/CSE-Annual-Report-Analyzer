import asyncio
from contextlib import asynccontextmanager, suppress

from beanie import init_beanie
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient

from . import scheduler
from .ingest import live
from .api import auth, companies, compare, market, ownership, portfolio, status, watchlist
from .core.config import settings
from .models import ALL_MODELS
from .seed import add_missing_companies, seed


@asynccontextmanager
async def lifespan(_: FastAPI):
    client = AsyncIOMotorClient(settings.mongo_uri)
    await init_beanie(database=client[settings.db_name], document_models=ALL_MODELS)
    if settings.auto_seed:
        n = await seed()
        if n:
            print(f"Seeded {n} companies")
        added = await add_missing_companies()
        if added:
            print(f"Added {added} new companies from data/companies.csv (run `quotes` to load their prices)")
    tasks = [asyncio.create_task(scheduler.loop())] if settings.scheduler_enabled else []
    if settings.scheduler_enabled and settings.live_enabled:
        tasks.append(asyncio.create_task(live.loop()))
    yield
    for task in tasks:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
    client.close()


app = FastAPI(title="CSE Platform API", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
for r in (auth.router, companies.router, compare.router, ownership.router, market.router, portfolio.router, watchlist.router, status.router):
    app.include_router(r, prefix="/api/v1")


@app.get("/health")
async def health():
    return {"status": "ok"}
