import httpx
from mcp.server.fastmcp import FastMCP

from .client import AdminAPI
from .config import MCPSettings
from .tools import catalog, content, orders, promotions, store

INSTRUCTIONS = """Admin control of the Kali Cosmetics store (products, stock, orders, shipping, storefront content,
media, settings, discounts, gift cards, returns, reviews, customers, inbox, analytics).

Rules:
- Money is in dollars (19.5 = $19.50). Dates are YYYY-MM-DD or ISO timestamps, UTC.
- Tools marked destructive or external return status "confirmation_required" with a preview when called without
  confirm=true. Nothing has changed at that point. Show the preview to the user, and only call again with
  confirm=true once they have approved that exact change. Never set confirm=true on your own initiative.
- Prefer reversible actions: hide products (active=false) and unpublish content instead of deleting them.
- Look up ids with list_* tools rather than guessing them.
- Every change is recorded in an audit log; recent_admin_actions shows it."""


def build_server(settings: MCPSettings | None = None, transport: httpx.AsyncBaseTransport | None = None,
                 **server_options) -> tuple[FastMCP, AdminAPI]:
    settings = settings or MCPSettings()
    api = AdminAPI(settings, transport=transport)
    provider = None
    if settings.public_url:
        # Sign-in on (auth.py): every request needs a signed-in admin or staff account, and acts as that person.
        from mcp.server.transport_security import TransportSecuritySettings

        from .auth import KaliOAuthProvider, attach, auth_settings
        provider = KaliOAuthProvider(settings, api)
        server_options = {
            # Each request stands alone, so a restart or a second worker never strands a connected client.
            "stateless_http": True, "json_response": True,
            # Behind the store's gateway the Host is the public one; the bearer token is what guards this server.
            "transport_security": TransportSecuritySettings(enable_dns_rebinding_protection=False),
            **server_options, "auth_server_provider": provider, "auth": auth_settings(settings),
        }
    mcp = FastMCP("kali-admin", instructions=INSTRUCTIONS, **server_options)
    if provider is not None: attach(mcp, provider)
    for area in (catalog, orders, content, store, promotions):
        area.register(mcp, api)
    return mcp, api
