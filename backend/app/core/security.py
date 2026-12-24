from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from .config import settings

_ph = PasswordHasher()


def hash_pw(pw: str) -> str:
    return _ph.hash(pw)


def verify_pw(hashed: str, pw: str) -> bool:
    try:
        return _ph.verify(hashed, pw)
    except (VerifyMismatchError, InvalidHashError):
        return False


def make_token(sub: str, kind: str, minutes: int) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    return jwt.encode({"sub": sub, "typ": kind, "exp": exp}, settings.jwt_secret, "HS256")


def decode(token: str, kind: str) -> dict:
    p = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    if p.get("typ") != kind:
        raise jwt.InvalidTokenError("wrong token type")
    return p
