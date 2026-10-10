"""Sign in with Google, for the website and both apps.

Every client gets an ID token from Google (Google Identity Services on the web, the native Google Sign-In SDK in
the apps) and posts it here. The token is verified locally against Google's published signing keys: signature,
expiry, issuer, and an audience that is one of this store's OAuth client IDs. Only then is the shopper matched:

* by Google account id (`sub`), for anyone who has signed in with Google before;
* otherwise by email, when Google says the address is verified: the existing Kali account is linked, so a
  shopper who registered with a password can also use Google and keeps their orders;
* otherwise a new account is created, exactly as registration does (referral, welcome inbox, welcome email).
"""
import secrets
from typing import Annotated, Any

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import emails, loyalty
from .config import get_settings
from .database import get_db
from .models import User
from .notifications import welcome as welcome_inbox
from .schemas import TokenOut, UserOut
from .security import create_token, hash_password
from .services import send_email

google_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"]
# Google rotates its keys every few days and serves them with long cache headers; an hour is well inside that.
_keys = jwt.PyJWKClient(GOOGLE_CERTS, cache_keys=True, lifespan=3600, timeout=10)


class GoogleSignInIn(BaseModel):
    # The ID token (a JWT) from Google. GIS calls it `credential`; the native SDKs call it `idToken`.
    credential: str = Field(min_length=20, max_length=4096)
    # A friend's referral code, applied only when this sign-in creates the account.
    referral_code: str | None = Field(default=None, max_length=20)


def signing_key(token: str) -> Any:
    """The Google public key that signed `token` (tests replace this)."""
    return _keys.get_signing_key_from_jwt(token).key


def verify_google_token(token: str, audiences: list[str]) -> dict:
    """The token's claims, or HTTPException: 401 when the token is not a valid Google token for this store,
    503 when Google's keys cannot be fetched."""
    try:
        key = signing_key(token)
    except jwt.PyJWKClientConnectionError as exc:
        raise HTTPException(503, "Google sign-in is unavailable right now. Please try again, or sign in with your email.") from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(401, "Google sign-in failed. Please try again.") from exc
    try:
        return jwt.decode(token, key, algorithms=["RS256"], audience=audiences, issuer=GOOGLE_ISSUERS, leeway=60,
                          options={"require": ["exp", "iat", "iss", "aud", "sub"]})
    except jwt.PyJWTError as exc:
        raise HTTPException(401, "Google sign-in failed. Please try again.") from exc


@google_router.post("/auth/google", response_model=TokenOut)
def google_sign_in(data: GoogleSignInIn, background: BackgroundTasks, db: Db):
    audiences = get_settings().google_client_ids
    if not audiences: raise HTTPException(503, "Google sign-in is not set up for this store.")
    claims = verify_google_token(data.credential, audiences)
    return sign_in_google_claims(claims, data.referral_code, background, db)


def sign_in_google_claims(claims: dict, referral_code: str | None, background: BackgroundTasks, db: Session) -> TokenOut:
    """Shared verified-identity path for GIS/native tokens and the browser code flow."""
    sub = str(claims["sub"])
    email = str(claims.get("email") or "").strip().lower()
    if not email or claims.get("email_verified") is not True:
        raise HTTPException(401, "Your Google account has no verified email address, so it cannot be used to sign in here.")

    user = db.scalar(select(User).where(User.google_sub == sub))
    created = False
    welcome = None
    if user is None:
        user = db.scalar(select(User).where(User.email == email))
        if user is not None:
            # The same person: Google has verified they own this address.
            user.google_sub = sub
        else:
            name = str(claims.get("name") or claims.get("given_name") or email.split("@")[0]).strip()[:120] or "Kali shopper"
            # No password yet: an unguessable one keeps the password form closed until they set their own.
            user = User(name=name, email=email, password_hash=hash_password(secrets.token_urlsafe(32)), google_sub=sub)
            db.add(user)
            db.flush()
            welcome = loyalty.apply_referral(db, user, referral_code)
            loyalty.award(db, user.id, "signup")
            welcome_inbox(db, user, welcome)
            created = True
    if not user.is_active: raise HTTPException(403, "This account has been disabled. Contact us if you think this is a mistake.")
    db.commit()
    db.refresh(user)
    if created: background.add_task(send_email, user.email, *emails.welcome(user, welcome))
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user), welcome_code=welcome, is_new=created)
