from beanie import PydanticObjectId
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field

from ..core.config import settings
from ..core.security import decode, hash_pw, make_token, verify_pw
from ..deps import current_user
from ..models import User

router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE = "refresh_token"


class Creds(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


def _issue(user: User, resp: Response):
    resp.set_cookie(COOKIE, make_token(str(user.id), "refresh", settings.refresh_days * 1440),
                    httponly=True, samesite="lax", secure=settings.cookie_secure,
                    max_age=settings.refresh_days * 86400, path="/api/v1/auth")
    return {"access_token": make_token(str(user.id), "access", settings.access_minutes),
            "user": {"email": user.email, "plan": user.plan}}


@router.post("/register", status_code=201)
async def register(body: Creds, resp: Response):
    email = body.email.lower()
    if await User.find_one(User.email == email):
        raise HTTPException(409, "An account with this email already exists")
    user = await User(email=email, password_hash=hash_pw(body.password)).insert()
    return _issue(user, resp)


@router.post("/login")
async def login(body: Creds, resp: Response):
    user = await User.find_one(User.email == body.email.lower())
    if not user or not verify_pw(user.password_hash, body.password):
        raise HTTPException(401, "Email or password is incorrect")
    return _issue(user, resp)


@router.post("/refresh")
async def refresh(resp: Response, refresh_token: str | None = Cookie(default=None)):
    try:
        user = await User.get(PydanticObjectId(decode(refresh_token or "", "refresh")["sub"]))
    except Exception:
        user = None
    if not user:
        raise HTTPException(401, "Session expired. Sign in again")
    return _issue(user, resp)


@router.post("/logout", status_code=204)
async def logout(resp: Response):
    resp.delete_cookie(COOKIE, path="/api/v1/auth")


@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"email": user.email, "plan": user.plan}
