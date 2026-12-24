import jwt
from beanie import PydanticObjectId
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .core.security import decode
from .models import User

_bearer = HTTPBearer(auto_error=False)


async def current_user(cred: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> User:
    if not cred:
        raise HTTPException(401, "Not authenticated")
    try:
        sub = decode(cred.credentials, "access")["sub"]
        user = await User.get(PydanticObjectId(sub))
    except Exception:
        raise HTTPException(401, "Invalid or expired token")
    if not user:
        raise HTTPException(401, "User not found")
    return user


def require_plan(*plans: str):
    async def dep(user: User = Depends(current_user)) -> User:
        if user.plan not in plans:
            raise HTTPException(403, f"This feature needs the {' or '.join(plans)} plan")
        return user
    return dep
