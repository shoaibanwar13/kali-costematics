"""The MCP server's only way into the store: the same /api/v1/admin/* endpoints the admin UI uses.

Going through HTTP rather than the database means every AI action is validated, versioned
(content.version bumps) and permission-checked exactly like a human admin's."""
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import httpx
from mcp.server.fastmcp.exceptions import ToolError

from .config import MCPSettings


class AuditLog:
    """Append-only JSON-lines record of every write the AI makes."""

    def __init__(self, path: str | None):
        self.path = Path(path) if path else None

    def record(self, method: str, path: str, status: int, body: Any = None, error: str | None = None, by: str | None = None) -> None:
        if not self.path: return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        entry = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "method": method, "path": path, "status": status}
        if by: entry["by"] = by
        if body is not None: entry["body"] = body
        if error: entry["error"] = error
        with self.path.open("a", encoding="utf-8") as sink: sink.write(json.dumps(entry, default=str) + "\n")

    def tail(self, limit: int) -> list[dict]:
        if not self.path or not self.path.exists(): return []
        lines = self.path.read_text(encoding="utf-8").splitlines()[-limit:]
        return [json.loads(line) for line in reversed(lines) if line.strip()]


def error_text(response: httpx.Response) -> str:
    try: detail = response.json().get("detail", response.text)
    except (ValueError, AttributeError): detail = response.text
    if isinstance(detail, list):  # FastAPI validation errors: name the field, drop the noise.
        detail = "; ".join(f"{'.'.join(str(part) for part in item.get('loc', [])[1:])}: {item.get('msg')}" for item in detail)
    return f"API {response.status_code}: {detail}"


class AdminAPI:
    def __init__(self, settings: MCPSettings, transport: httpx.AsyncBaseTransport | None = None):
        self.settings = settings
        self.audit = AuditLog(settings.audit_log)
        self.token = settings.admin_token or None
        self.http = httpx.AsyncClient(base_url=settings.api_url.rstrip("/"), transport=transport, timeout=60)
        # With sign-in on (auth.py) this returns a store token for whoever authorized the current request, and
        # their email; the shared admin login is then never used.
        self.signer: Callable[[], tuple[str, str]] | None = None

    async def login(self) -> None:
        if not (self.settings.admin_email and self.settings.admin_password):
            raise ToolError("No admin credentials: set KALI_MCP_ADMIN_TOKEN, or KALI_MCP_ADMIN_EMAIL and KALI_MCP_ADMIN_PASSWORD")
        try: response = await self.http.post("/auth/login", json={"email": self.settings.admin_email, "password": self.settings.admin_password})
        except httpx.TransportError as exc: raise ToolError(f"Cannot reach the API at {self.settings.api_url}: {exc}") from exc
        if response.status_code != 200: raise ToolError(f"Admin login failed. {error_text(response)}")
        payload = response.json()
        if not payload["user"]["is_admin"]: raise ToolError(f"{self.settings.admin_email} is not an administrator")
        self.token = payload["access_token"]

    async def request(self, method: str, path: str, *, json: Any = None, params: dict | None = None,
                      files: dict | None = None, data: dict | None = None) -> Any:
        actor = None
        if self.signer is not None: token, actor = self.signer()
        else:
            if not self.token: await self.login()
            token = self.token
        params = {key: value for key, value in (params or {}).items() if value is not None}
        response = None
        for attempt in (1, 2):
            try:
                response = await self.http.request(method, path, json=json, params=params, files=files, data=data,
                                                   headers={"Authorization": f"Bearer {token}", "X-Admin-Source": "mcp"})
            except httpx.TransportError as exc:
                raise ToolError(f"Cannot reach the API at {self.settings.api_url}: {exc}") from exc
            # A stored token can expire mid-session; a fresh login is retried once when we own the credentials.
            if response.status_code == 401 and attempt == 1 and self.signer is None and self.settings.admin_email:
                await self.login(); token = self.token; continue
            break
        writes = method != "GET"
        if response.status_code == 401 and self.signer is not None:
            raise ToolError("Your account can no longer use the store admin. Connect again to sign in.")
        if response.status_code >= 400:
            message = error_text(response)
            if response.status_code == 403 and actor:
                # Say whose permissions these are, so the assistant can tell the person what to do about it.
                message += (f" You are connected as {actor}, a staff account whose role does not include this. The store owner can add the "
                            "permission to the role (Admin > Staff), or you can reconnect with an owner account.")
            if writes: self.audit.record(method, path, response.status_code, json or data, message, by=actor)
            raise ToolError(message)
        if writes: self.audit.record(method, path, response.status_code, json or data, by=actor)
        return response.json() if response.content else None

    async def get(self, path: str, **params: Any) -> Any: return await self.request("GET", path, params=params)
    async def post(self, path: str, body: Any = None, **kwargs: Any) -> Any: return await self.request("POST", path, json=body, **kwargs)
    async def put(self, path: str, body: Any) -> Any: return await self.request("PUT", path, json=body)
    async def patch(self, path: str, body: Any = None, **params: Any) -> Any: return await self.request("PATCH", path, json=body, params=params)
    async def delete(self, path: str) -> Any: return await self.request("DELETE", path)

    async def aclose(self) -> None: await self.http.aclose()
