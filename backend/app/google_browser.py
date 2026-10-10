"""System-browser Google OAuth; return only a single-use, device-PKCE-bound code to the app."""
import base64
import hashlib
import hmac
import logging
import secrets
import time
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, update

from .config import get_settings
from .google_auth import Db, sign_in_google_claims, verify_google_token
from .models import GoogleBrowserSession
from .schemas import TokenOut

log = logging.getLogger(__name__)
browser_google_router = APIRouter(prefix="/auth/google/browser")
COOKIE = "kali_google_state"
COOKIE_PATH = "/api/v1/auth/google/browser"
APP_RETURN = "kali://login"
NO_STORE = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def challenge(value: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(value.encode()).digest()).decode().rstrip("=")


def callback_uri(origin: str | None = None) -> str:
    settings = get_settings()
    return (origin or settings.public_url).rstrip("/") + settings.api_prefix + "/auth/google/browser/callback"


def callback_origin_for(request: Request) -> str:
    """Use a configured HTTPS storefront for this app build, never an arbitrary Host header."""
    settings = get_settings()
    host = (request.url.hostname or "").lower().removeprefix("www.")
    for origin in (settings.public_url, *settings.cors_origins):
        parsed = urlsplit(origin)
        if parsed.scheme == "https" and parsed.hostname == host:
            return origin.rstrip("/")
    return settings.public_url.rstrip("/")


def configured():
    settings = get_settings()
    if not settings.google_web_client_id or not settings.google_client_secret:
        raise HTTPException(503, "Google browser sign-in is not configured yet. Please use email sign-in.")
    return settings


class BrowserBeginIn(BaseModel):
    code_challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    referral_code: str | None = Field(default=None, max_length=20)


class BrowserExchangeIn(BaseModel):
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    state: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    code_verifier: str = Field(pattern=r"^[A-Za-z0-9._~-]{43,128}$")


@browser_google_router.post("/begin")
def begin(data: BrowserBeginIn, db: Db, response: Response, request: Request):
    response.headers.update(NO_STORE)
    configured()
    now = int(time.time())
    db.execute(delete(GoogleBrowserSession).where(GoogleBrowserSession.expires_at <= now))
    state = secrets.token_urlsafe(32)
    origin = callback_origin_for(request)
    db.add(GoogleBrowserSession(id=state, device_challenge=data.code_challenge,
                               oauth_verifier=secrets.token_urlsafe(48), nonce=secrets.token_urlsafe(32),
                               expires_at=now + 600, phase="pending", referral_code=data.referral_code,
                               callback_origin=origin))
    db.commit()
    # Use the callback's canonical origin for both start and callback so the state cookie matches.
    browser_url = callback_uri(origin).removesuffix("/callback") + "/start?" + urlencode({"state": state})
    return {"browser_url": browser_url, "state": state}


@browser_google_router.get("/start")
def start(state: str, db: Db):
    settings = configured()
    session = db.get(GoogleBrowserSession, state)
    if not session or session.phase != "pending" or session.expires_at <= time.time():
        raise HTTPException(400, "Google sign-in expired. Start again from the app.")
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": settings.google_web_client_id, "redirect_uri": callback_uri(session.callback_origin),
        "response_type": "code", "scope": "openid email profile", "prompt": "select_account",
        "state": state, "nonce": session.nonce,
        "code_challenge": challenge(session.oauth_verifier), "code_challenge_method": "S256",
    })
    response = RedirectResponse(url, status_code=302, headers=NO_STORE)
    response.set_cookie(COOKIE, state, max_age=600, httponly=True,
                        secure=settings.environment == "production", samesite="lax", path=COOKIE_PATH)
    return response


def failure_reason(failure: Exception) -> str:
    """Why the callback gave up, for the server log only: an error class and Google's own error code (such as
    `invalid_client` for a wrong client secret, `invalid_grant` for a spent code). Never a token, code or secret."""
    if isinstance(failure, httpx.HTTPStatusError):
        try: code = str(failure.response.json().get("error", ""))[:40]
        except ValueError: code = ""
        return f"Google's token endpoint answered {failure.response.status_code} {code}".strip()
    if isinstance(failure, httpx.HTTPError): return f"could not reach Google ({type(failure).__name__})"
    if isinstance(failure, HTTPException): return f"the ID token was not accepted ({failure.status_code})"
    if isinstance(failure, ValueError): return str(failure)[:60]
    return f"unexpected answer from Google ({type(failure).__name__})"


def return_to_app(state: str, **params):
    response = RedirectResponse(APP_RETURN + "?" + urlencode({"state": state, **params}),
                                status_code=302, headers=NO_STORE)
    response.delete_cookie(COOKIE, path=COOKIE_PATH)
    return response


@browser_google_router.get("/callback")
def callback(request: Request, db: Db, state: str = "", code: str = "", error: str = ""):
    settings = configured()
    cookie = request.cookies.get(COOKIE, "")
    if not state or not cookie or not hmac.compare_digest(state, cookie):
        raise HTTPException(400, "Invalid Google sign-in state. Start again from the app.")
    # Claim this OAuth request atomically, preventing simultaneous callback replay.
    session = db.execute(update(GoogleBrowserSession).where(
        GoogleBrowserSession.id == state, GoogleBrowserSession.phase == "pending",
        GoogleBrowserSession.expires_at > int(time.time()),
    ).values(phase="processing").returning(GoogleBrowserSession)).scalar_one_or_none()
    if session is None:
        raise HTTPException(400, "Google sign-in expired or was already used.")
    db.commit()
    if error or not code:
        return return_to_app(state, error="cancelled" if error == "access_denied" else "failed")
    try:
        result = httpx.post("https://oauth2.googleapis.com/token", data={
            "client_id": settings.google_web_client_id, "client_secret": settings.google_client_secret,
            "redirect_uri": callback_uri(session.callback_origin), "grant_type": "authorization_code", "code": code,
            "code_verifier": session.oauth_verifier,
        }, timeout=15)
        result.raise_for_status()
        claims = verify_google_token(result.json()["id_token"], [settings.google_web_client_id])
        if not hmac.compare_digest(str(claims.get("nonce", "")), session.nonce):
            raise ValueError("nonce mismatch")
        if not claims.get("email") or claims.get("email_verified") is not True:
            raise ValueError("unverified email")
    except (httpx.HTTPError, HTTPException, ValueError, KeyError, TypeError) as failure:
        # Never put Google tokens, codes, provider errors or secrets in the redirect/error body.
        # The reason goes to the server log, so a wrong client secret can be told from a spent code.
        log.warning("Google browser sign-in failed at the callback: %s", failure_reason(failure))
        return return_to_app(state, error="failed")
    handoff = secrets.token_urlsafe(32)
    session.claims = {key: claims[key] for key in ("sub", "email", "email_verified", "name", "given_name") if key in claims}
    session.handoff_hash = digest(handoff)
    session.oauth_verifier = ""  # Google code is spent; discard the verifier too.
    session.expires_at = int(time.time()) + 120
    session.phase = "ready"
    db.commit()
    return return_to_app(state, code=handoff)


@browser_google_router.post("/exchange", response_model=TokenOut)
def exchange(data: BrowserExchangeIn, background: BackgroundTasks, db: Db, response: Response):
    response.headers.update(NO_STORE)
    # Atomic delete + return makes the handoff single-use even across backend workers.
    session = db.execute(delete(GoogleBrowserSession).where(
        GoogleBrowserSession.id == data.state, GoogleBrowserSession.phase == "ready",
        GoogleBrowserSession.handoff_hash == digest(data.code),
        GoogleBrowserSession.device_challenge == challenge(data.code_verifier),
        GoogleBrowserSession.expires_at > int(time.time()),
    ).returning(GoogleBrowserSession)).scalar_one_or_none()
    if session is None or not session.claims:
        raise HTTPException(401, "Google sign-in expired or is invalid. Please try again.")
    return sign_in_google_claims(session.claims, session.referral_code, background, db)
