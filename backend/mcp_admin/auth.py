"""Sign-in for the HTTP server: OAuth 2.1, the way claude.ai and other MCP clients connect to a remote server.

Who may connect: the people who can use the store's admin. That is an owner (admin) account, or a staff account
with an active role. A customer account is refused, however correct its password. The check is the store's own:
the email and password go to `/auth/login`, then `/admin/access` says whether the account is owner or staff.

What a connected person can do: exactly what they can do in the admin. Every tool call goes to the API with a
short-lived token for *that* person, so the API applies their role's permissions and their branches, and a
deactivated account or a removed role stops working at the next call. The connector's own tokens are random
strings kept only as hashes; they carry no power outside this server.

Any assistant or agent may ask to connect: clients register themselves (dynamic client registration), as Claude,
ChatGPT and others expect. That is safe because asking gets an app nothing: a person with an admin or staff account
still has to sign in on this server's own page, which names the app and where it will return to, and warns when
that is not one of the well-known assistants. `KALI_MCP_REDIRECT_HOSTS` can limit which apps may ask.
"""
import base64
import hashlib
import hmac
import html
import json
import logging
import os
import re
import secrets
import sqlite3
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import urlparse

import httpx
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import (AccessToken, AuthorizationCode, AuthorizationParams, AuthorizeError,
                                      OAuthAuthorizationServerProvider, RefreshToken, RegistrationError, TokenError,
                                      construct_redirect_uri)
from mcp.server.auth.settings import AuthSettings, ClientRegistrationOptions, RevocationOptions
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from .client import AdminAPI
from .config import MCPSettings

log = logging.getLogger("mcp_admin.auth")
LOGIN_PATH = "/mcp-auth/login"
HEALTH_PATH = "/mcp-auth/health"
PENDING_SECONDS = 600       # how long a sign-in page stays valid
CODE_SECONDS = 300          # how long the client has to exchange the authorization code
API_TOKEN_SECONDS = 600     # the store token minted for each tool call
MAX_CLIENTS = 500
FAILURES_ALLOWED = 8        # wrong passwords per address or email, per window
FAILURE_WINDOW = 900

# Named plainly on the sign-in page; anything else gets a caution beside it.
KNOWN_HOSTS = {"claude.ai", "claude.com", "chatgpt.com", "platform.openai.com", "localhost", "127.0.0.1"}
# A return address must be a real destination, never something a browser would run or read from disk.
BLOCKED_SCHEMES = {"javascript", "data", "file", "vbscript", "blob", "about", "ftp", "ws", "wss"}

SCHEMA = """
create table if not exists clients (client_id text primary key, data text not null, created_at integer not null);
create table if not exists pending (id text primary key, client_id text not null, params text not null, expires_at integer not null);
create table if not exists codes (code_hash text primary key, client_id text not null, data text not null, expires_at integer not null);
create table if not exists sessions (id text primary key, user_id integer not null, email text not null, name text, role text,
                                     client_id text not null, created_at integer not null, last_used_at integer not null);
create table if not exists tokens (token_hash text primary key, kind text not null, session_id text not null, client_id text not null,
                                   scopes text not null, resource text, expires_at integer not null);
create index if not exists tokens_session on tokens (session_id);
"""


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def mint_api_token(secret_key: str, user_id: int, seconds: int = API_TOKEN_SECONDS) -> str:
    """A store API token for `user_id`, in the format app/security.py verifies (tests keep the two in step).
    Short-lived on purpose: it is made per call and never leaves this server."""
    payload = {"sub": user_id, "exp": int(time.time()) + seconds}
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
    return f"{body}.{hmac.new(secret_key.encode(), body.encode(), hashlib.sha256).hexdigest()}"


class KaliAccessToken(AccessToken):
    user_id: int
    email: str
    session_id: str


class KaliAuthorizationCode(AuthorizationCode):
    user_id: int
    email: str
    name: str | None = None
    role: str | None = None


class Store:
    """The connector's own small database (SQLite): registered clients, sign-ins in progress, and tokens (hashed)."""

    def __init__(self, path: str):
        if path != ":memory:": Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        with self.lock: self.db.executescript(SCHEMA)
        # It holds client registrations and token hashes: nobody else on the machine needs to read it.
        if path != ":memory:":
            try: os.chmod(path, 0o600)
            except OSError: pass

    def run(self, sql: str, *args) -> sqlite3.Cursor:
        with self.lock: return self.db.execute(sql, args)

    def one(self, sql: str, *args) -> sqlite3.Row | None:
        with self.lock: return self.db.execute(sql, args).fetchone()

    def sweep(self) -> None:
        moment = int(time.time())
        for table in ("pending", "codes", "tokens"): self.run(f"delete from {table} where expires_at <= ?", moment)
        # A session with no token left (all expired or revoked) is over.
        self.run("delete from sessions where id not in (select session_id from tokens)")


class KaliOAuthProvider(OAuthAuthorizationServerProvider[KaliAuthorizationCode, RefreshToken, KaliAccessToken]):
    def __init__(self, settings: MCPSettings, api: AdminAPI):
        if not settings.secret_key: raise RuntimeError("Sign-in needs SECRET_KEY (the store's own), to act as the person who signs in")
        self.settings, self.api = settings, api
        self.public = settings.public_url.rstrip("/")
        self.store = Store(settings.auth_db)
        self.hosts = {host.strip().lower() for host in settings.redirect_hosts.split(",") if host.strip()}
        self.failures: dict[str, deque] = defaultdict(deque)

    # --- clients ---------------------------------------------------------------------------------------

    async def get_client(self, client_id: str) -> OAuthClientInformationFull | None:
        row = self.store.one("select data from clients where client_id = ?", client_id)
        return OAuthClientInformationFull.model_validate_json(row["data"]) if row else None

    def redirect_allowed(self, uri: str) -> bool:
        parsed = urlparse(str(uri))
        scheme, host = parsed.scheme.lower(), (parsed.hostname or "").lower()
        if scheme in ("http", "https"):
            if not host or parsed.username or parsed.password: return False
            if "*" not in self.hosts and host not in self.hosts: return False
            # Plain http is only for a client on the same computer (Claude Code, Claude Desktop, local agents).
            return scheme == "https" or host in ("localhost", "127.0.0.1", "::1")
        # An installed app's own link scheme (cursor://, vscode://...): only when any app may ask.
        return "*" in self.hosts and bool(re.fullmatch(r"[a-z][a-z0-9+.\-]{1,40}", scheme)) and scheme not in BLOCKED_SCHEMES

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        refused = [str(uri) for uri in client_info.redirect_uris or [] if not self.redirect_allowed(str(uri))]
        if refused or not client_info.redirect_uris:
            # Said in the log too, so an app that cannot connect can be told from one that should not.
            log.warning("Refused to register %r: return address not on the allowed hosts: %s", client_info.client_name,
                        ", ".join(sorted({urlparse(uri).hostname or uri[:40] for uri in refused})) or "(none given)")
            allowed = "an https address, an app link, or this computer" if "*" in self.hosts else ", ".join(sorted(self.hosts))
            raise RegistrationError("invalid_redirect_uri", f"This server only signs in clients that return to: {allowed}")
        self.store.sweep()
        count = self.store.one("select count(*) as n from clients")["n"]
        if count >= MAX_CLIENTS:
            # Make room by dropping the oldest clients nobody is signed in through.
            self.store.run("delete from clients where client_id in (select client_id from clients where client_id not in "
                           "(select client_id from sessions) order by created_at limit ?)", max(1, count - MAX_CLIENTS + 1))
        self.store.run("insert or replace into clients (client_id, data, created_at) values (?, ?, ?)",
                       client_info.client_id, client_info.model_dump_json(), int(time.time()))

    # --- the sign-in page --------------------------------------------------------------------------------

    async def authorize(self, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
        if not self.redirect_allowed(str(params.redirect_uri)): raise AuthorizeError("invalid_request", "That redirect address is not allowed")
        self.store.sweep()
        pending = secrets.token_urlsafe(32)
        self.store.run("insert into pending (id, client_id, params, expires_at) values (?, ?, ?, ?)",
                       pending, client.client_id, params.model_dump_json(), int(time.time()) + PENDING_SECONDS)
        return f"{self.public}{LOGIN_PATH}?txn={pending}"

    def pending(self, txn: str) -> tuple[OAuthClientInformationFull, AuthorizationParams] | None:
        row = self.store.one("select client_id, params from pending where id = ? and expires_at > ?", txn, int(time.time()))
        if not row: return None
        client = self.store.one("select data from clients where client_id = ?", row["client_id"])
        if not client: return None
        return OAuthClientInformationFull.model_validate_json(client["data"]), AuthorizationParams.model_validate_json(row["params"])

    def blocked(self, *keys: str) -> bool:
        cutoff = time.time() - FAILURE_WINDOW
        for key in keys:
            window = self.failures[key]
            while window and window[0] < cutoff: window.popleft()
            if len(window) >= FAILURES_ALLOWED: return True
        return False

    def failed(self, *keys: str) -> None:
        for key in keys: self.failures[key].append(time.time())

    async def check_account(self, email: str, password: str) -> dict:
        """The store's verdict on these credentials: the account's access, or ToolError with what to tell them."""
        try:
            login = await self.api.http.post("/auth/login", json={"email": email, "password": password})
            if login.status_code == 429: raise ToolError("Too many sign-in attempts. Please wait a few minutes and try again.")
            if login.status_code != 200: raise ToolError("That email and password do not match a store account.")
            token = login.json()["access_token"]
            access = await self.api.http.get("/admin/access", headers={"Authorization": f"Bearer {token}"})
        except httpx.TransportError as error:
            raise ToolError("The store could not be reached to check your account. Please try again in a moment.") from error
        if access.status_code != 200:
            raise ToolError("This account cannot connect. Only store admin and staff accounts can.")
        return access.json()

    def issue_code(self, client: OAuthClientInformationFull, params: AuthorizationParams, account: dict) -> str:
        code = secrets.token_urlsafe(32)
        data = KaliAuthorizationCode(
            code=code, scopes=params.scopes or (client.scope.split() if client.scope else []), expires_at=time.time() + CODE_SECONDS,
            client_id=client.client_id, code_challenge=params.code_challenge, redirect_uri=params.redirect_uri,
            redirect_uri_provided_explicitly=params.redirect_uri_provided_explicitly, resource=params.resource,
            subject=str(account["id"]), user_id=int(account["id"]), email=str(account["email"]), name=account.get("name"), role=account.get("role"))
        self.store.run("insert into codes (code_hash, client_id, data, expires_at) values (?, ?, ?, ?)",
                       digest(code), client.client_id, data.model_dump_json(), int(data.expires_at))
        return code

    # --- codes and tokens --------------------------------------------------------------------------------

    async def load_authorization_code(self, client: OAuthClientInformationFull, authorization_code: str) -> KaliAuthorizationCode | None:
        row = self.store.one("select data from codes where code_hash = ? and client_id = ? and expires_at > ?",
                             digest(authorization_code), client.client_id, int(time.time()))
        return KaliAuthorizationCode.model_validate_json(row["data"]) if row else None

    def issue_tokens(self, session_id: str, client_id: str, scopes: list[str], resource: str | None) -> OAuthToken:
        access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        moment = int(time.time())
        lifetime = self.settings.access_token_minutes * 60
        for token, kind, expires in ((access, "access", moment + lifetime), (refresh, "refresh", moment + self.settings.refresh_token_days * 86400)):
            self.store.run("insert into tokens (token_hash, kind, session_id, client_id, scopes, resource, expires_at) values (?, ?, ?, ?, ?, ?, ?)",
                           digest(token), kind, session_id, client_id, " ".join(scopes), resource, expires)
        return OAuthToken(access_token=access, token_type="Bearer", expires_in=lifetime, refresh_token=refresh, scope=" ".join(scopes) or None)

    async def exchange_authorization_code(self, client: OAuthClientInformationFull, authorization_code: KaliAuthorizationCode) -> OAuthToken:
        # Deleting first makes the code single-use even if two requests race for it.
        taken = self.store.run("delete from codes where code_hash = ? and client_id = ?", digest(authorization_code.code), client.client_id)
        if taken.rowcount != 1: raise TokenError("invalid_grant", "This authorization code has already been used")
        session_id = secrets.token_urlsafe(16)
        moment = int(time.time())
        self.store.run("insert into sessions (id, user_id, email, name, role, client_id, created_at, last_used_at) values (?, ?, ?, ?, ?, ?, ?, ?)",
                       session_id, authorization_code.user_id, authorization_code.email, authorization_code.name, authorization_code.role,
                       client.client_id, moment, moment)
        return self.issue_tokens(session_id, client.client_id, authorization_code.scopes, authorization_code.resource)

    def token_row(self, token: str, kind: str) -> sqlite3.Row | None:
        return self.store.one("select t.*, s.user_id, s.email from tokens t join sessions s on s.id = t.session_id "
                              "where t.token_hash = ? and t.kind = ? and t.expires_at > ?", digest(token), kind, int(time.time()))

    async def load_refresh_token(self, client: OAuthClientInformationFull, refresh_token: str) -> RefreshToken | None:
        row = self.token_row(refresh_token, "refresh")
        if not row or row["client_id"] != client.client_id: return None
        return RefreshToken(token=refresh_token, client_id=row["client_id"], scopes=row["scopes"].split(), expires_at=row["expires_at"], subject=str(row["user_id"]))

    def end_session(self, session_id: str) -> None:
        self.store.run("delete from tokens where session_id = ?", session_id)
        self.store.run("delete from sessions where id = ?", session_id)

    async def exchange_refresh_token(self, client: OAuthClientInformationFull, refresh_token: RefreshToken, scopes: list[str]) -> OAuthToken:
        row = self.token_row(refresh_token.token, "refresh")
        if not row: raise TokenError("invalid_grant", "This sign-in has ended. Connect again.")
        # Staying connected is re-earned at every refresh: a deactivated account or a removed role ends it here.
        try:
            access = await self.api.http.get("/admin/access", headers={"Authorization": f"Bearer {mint_api_token(self.settings.secret_key, row['user_id'])}"})
            if access.status_code in (401, 403):
                self.end_session(row["session_id"])
                raise TokenError("invalid_grant", "This account no longer has access to the store admin")
        except httpx.TransportError:
            pass  # the store is briefly unreachable: that is not a reason to sign anyone out
        resource = row["resource"]
        self.store.run("delete from tokens where session_id = ?", row["session_id"])  # rotate: the old pair stops working
        self.store.run("update sessions set last_used_at = ? where id = ?", int(time.time()), row["session_id"])
        return self.issue_tokens(row["session_id"], client.client_id, scopes or row["scopes"].split(), resource)

    async def load_access_token(self, token: str) -> KaliAccessToken | None:
        row = self.token_row(token, "access")
        if not row: return None
        return KaliAccessToken(token=token, client_id=row["client_id"], scopes=row["scopes"].split(), expires_at=row["expires_at"],
                               resource=row["resource"], subject=str(row["user_id"]), user_id=row["user_id"], email=row["email"], session_id=row["session_id"])

    async def revoke_token(self, token: KaliAccessToken | RefreshToken) -> None:
        row = self.store.one("select session_id from tokens where token_hash = ?", digest(token.token))
        if row: self.end_session(row["session_id"])

    # --- acting as the signed-in person ----------------------------------------------------------------------

    def signer(self) -> tuple[str, str]:
        """For the current request: a short-lived store token for whoever authorized this connection, and who."""
        access = get_access_token()
        if not isinstance(access, KaliAccessToken): raise ToolError("Not signed in. Connect to the store again.")
        return mint_api_token(self.settings.secret_key, access.user_id), access.email


PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Sign in · Kali Cosmetics admin</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f4efe9;color:#171214;font:16px/1.5 Helvetica,Arial,sans-serif}}
main{{width:100%;max-width:420px;background:#fbf9f6;border:1px solid #e3dcd4;padding:36px 32px}}
.eyebrow{{margin:0 0 10px;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#e53255}}
h1{{margin:0 0 12px;font:400 30px/1.15 Georgia,serif}}p{{margin:0 0 16px;color:#5f5559;font-size:14px}}
label{{display:block;margin:16px 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase}}
input{{width:100%;padding:12px;border:1px solid #cfc6bd;background:#fff;font:inherit;color:inherit}}input:focus{{outline:2px solid #41152f;outline-offset:1px}}
button{{width:100%;margin-top:24px;padding:14px;border:0;background:#171214;color:#fff;font:600 13px/1 Helvetica,Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer}}
.error{{margin:16px 0 0;padding:12px;border-left:3px solid #e53255;background:#fdeef1;color:#7a1026;font-size:14px}}
.who{{padding:12px;background:#f1eae3;color:#171214;font-size:14px}}.small{{margin:20px 0 0;font-size:12px}}
</style></head><body><main>
<p class="eyebrow">Kali Cosmetics admin</p>
<h1>{heading}</h1>
{body}
</main></body></html>"""

FORM = """<p class="who"><b>{client}</b> wants to manage the store on your behalf, and will return to <b>{host}</b>.</p>
{caution}
<p>Sign in with your store admin or staff account. It will be able to do what your account can do in the admin, nothing more.</p>
{error}
<form method="post" action="{action}" autocomplete="on">
<input type="hidden" name="txn" value="{txn}">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required value="{email}" autofocus>
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<button type="submit">Sign in and connect</button>
</form>
<p class="small">Only store admin and staff accounts can connect. Customer accounts cannot.</p>"""

HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff",
           "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}


def page(heading: str, body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(PAGE.format(heading=html.escape(heading), body=body), status_code=status, headers=HEADERS)


def form(provider: KaliOAuthProvider, txn: str, client: OAuthClientInformationFull, params: AuthorizationParams,
         error: str | None = None, email: str = "", status: int = 200) -> HTMLResponse:
    target = urlparse(str(params.redirect_uri))
    host = (target.hostname or "").lower()
    # Where it really goes: the site for a web app, the app's own link for an installed one.
    shown = host if target.scheme in ("http", "https") else f"{target.scheme}:// (an app on this device)"
    caution = "" if host in KNOWN_HOSTS else CAUTION
    body = FORM.format(client=html.escape(client.client_name or "An assistant"), host=html.escape(shown), caution=caution,
                       error=f'<p class="error" role="alert">{html.escape(error)}</p>' if error else "", action=LOGIN_PATH,
                       txn=html.escape(txn, quote=True), email=html.escape(email, quote=True))
    return page("Sign in to connect", body, status)


CAUTION = ('<p class="error" role="note">This is not one of the assistants we recognise (Claude, ChatGPT). Continue only if you '
           "started this connection yourself, just now, in an app you trust. If a link or a message brought you here, close this page.</p>")
EXPIRED = "<p>This sign-in page has expired or was already used. Go back to the app you were connecting from and start again.</p>"


def attach(mcp: FastMCP, provider: KaliOAuthProvider) -> None:
    """Adds the sign-in page to the server, and makes every tool call act as the signed-in person."""
    provider.api.signer = provider.signer

    @mcp.custom_route(HEALTH_PATH, methods=["GET"], include_in_schema=False)
    async def health(request: Request) -> Response:
        return JSONResponse({"status": "ok"})

    @mcp.custom_route(LOGIN_PATH, methods=["GET", "POST"], include_in_schema=False)
    async def login(request: Request) -> Response:
        if request.method == "GET":
            txn = request.query_params.get("txn", "")
            found = provider.pending(txn)
            return form(provider, txn, *found) if found else page("Start again", EXPIRED, 400)
        data = await request.form()
        txn, email, password = str(data.get("txn", "")), str(data.get("email", "")).strip().lower(), str(data.get("password", ""))
        found = provider.pending(txn)
        if not found: return page("Start again", EXPIRED, 400)
        client, params = found
        if not email or not password: return form(provider, txn, client, params, "Enter your email and password.", email, 400)
        caller = (request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "unknown"))
        keys = (f"ip:{caller}", f"email:{email}")
        if provider.blocked(*keys):
            return form(provider, txn, client, params, "Too many attempts. Please wait a few minutes and try again.", email, 429)
        try:
            account = await provider.check_account(email, password)
        except ToolError as refusal:
            provider.failed(*keys)
            return form(provider, txn, client, params, str(refusal), email, 401)
        # The page is spent the moment it succeeds; the code it led to can itself be used once.
        used = provider.store.run("delete from pending where id = ?", txn)
        if used.rowcount != 1: return page("Start again", EXPIRED, 400)
        code = provider.issue_code(client, params, account)
        return RedirectResponse(construct_redirect_uri(str(params.redirect_uri), code=code, state=params.state), status_code=302, headers={"Cache-Control": "no-store"})


def auth_settings(settings: MCPSettings) -> AuthSettings:
    public = settings.public_url.rstrip("/")
    return AuthSettings(issuer_url=public, resource_server_url=f"{public}/mcp",
                        client_registration_options=ClientRegistrationOptions(enabled=True),
                        revocation_options=RevocationOptions(enabled=True))
