from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND = Path(__file__).resolve().parent.parent


class MCPSettings(BaseSettings):
    """Reads KALI_MCP_* variables, falling back to the backend's own ADMIN_EMAIL/ADMIN_PASSWORD
    in backend/.env so a local setup needs no extra configuration."""
    api_url: str = Field(default="http://localhost:8000/api/v1", validation_alias=AliasChoices("KALI_MCP_API_URL", "KALI_API_URL"))
    admin_email: str = Field(default="", validation_alias=AliasChoices("KALI_MCP_ADMIN_EMAIL", "ADMIN_EMAIL"))
    admin_password: str = Field(default="", validation_alias=AliasChoices("KALI_MCP_ADMIN_PASSWORD", "ADMIN_PASSWORD"))
    admin_token: str = Field(default="", validation_alias=AliasChoices("KALI_MCP_ADMIN_TOKEN"))
    audit_log: str = Field(default=str(BACKEND / "mcp_audit.log"), validation_alias=AliasChoices("KALI_MCP_AUDIT_LOG"))

    # Sign-in for the HTTP server (auth.py). Setting `public_url` (the https origin the server is reached at,
    # e.g. https://shop.example.com) switches it on: every request then needs a signed-in admin or staff account,
    # and the shared admin login above is no longer used.
    public_url: str = Field(default="", validation_alias=AliasChoices("KALI_MCP_PUBLIC_URL"))
    # The store's own SECRET_KEY, to make each signed-in person a short-lived store token for their tool calls.
    secret_key: str = Field(default="", validation_alias=AliasChoices("KALI_MCP_SECRET_KEY", "SECRET_KEY"))
    auth_db: str = Field(default=str(BACKEND / "mcp_auth.db"), validation_alias=AliasChoices("KALI_MCP_AUTH_DB"))
    # Which apps may ask people to sign in, by where they send people back to. "*" is any assistant or agent
    # (an https address, an app's own link scheme, or this computer). A comma-separated list of hosts limits it
    # to those. Who may sign in does not depend on this: that is always admin and staff accounts only.
    redirect_hosts: str = Field(default="*", validation_alias=AliasChoices("KALI_MCP_REDIRECT_HOSTS"))
    access_token_minutes: int = Field(default=60, validation_alias=AliasChoices("KALI_MCP_ACCESS_TOKEN_MINUTES"))
    refresh_token_days: int = Field(default=30, validation_alias=AliasChoices("KALI_MCP_REFRESH_TOKEN_DAYS"))

    model_config = SettingsConfigDict(env_file=BACKEND / ".env", extra="ignore")
