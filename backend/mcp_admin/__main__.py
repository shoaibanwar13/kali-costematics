"""Run the admin MCP server.

    python -m mcp_admin                      # stdio, for Claude Code / Claude Desktop
    python -m mcp_admin --http --port 8765   # streamable HTTP at http://127.0.0.1:8765/mcp

Without KALI_MCP_PUBLIC_URL the HTTP mode has no sign-in: anyone who can reach the port acts as the store admin,
so it only runs on this computer (127.0.0.1). With KALI_MCP_PUBLIC_URL set (the https address it is reached at)
every request needs a signed-in admin or staff account (auth.py), and it may listen for the outside world."""
import argparse

from .config import MCPSettings
from .server import build_server


def main() -> None:
    parser = argparse.ArgumentParser(prog="mcp_admin", description="Kali Cosmetics admin MCP server")
    parser.add_argument("--http", action="store_true", help="serve streamable HTTP instead of stdio")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    settings = MCPSettings()
    if args.http and not settings.public_url and args.host not in ("127.0.0.1", "localhost", "::1"):
        parser.error("Refusing to listen beyond this computer without sign-in: set KALI_MCP_PUBLIC_URL (see README), or use --host 127.0.0.1")
    mcp, _ = build_server(settings, host=args.host, port=args.port)
    mcp.run("streamable-http" if args.http else "stdio")


if __name__ == "__main__":
    main()
