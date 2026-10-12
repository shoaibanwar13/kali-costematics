# Kali admin MCP server

Every store admin operation as a tool an AI assistant (Claude Code, Claude Desktop) can call.
The server signs in as an admin and goes through the same `/api/v1/admin/*` endpoints as the admin UI,
so validation, permissions and cache versioning are identical to a human admin's.

## Run

The API must be running (see `backend/README.md`). Then:

```powershell
# from backend/
.venv\Scripts\python.exe -m mcp_admin                    # stdio (what Claude Code / Desktop use)
.venv\Scripts\python.exe -m mcp_admin --http --port 8765  # streamable HTTP at http://127.0.0.1:8765/mcp
```

Claude Code picks it up automatically from `.mcp.json` at the repo root (server name `kali-admin`).
For Claude Desktop, add the same command with the full path to `backend\.venv\Scripts\python.exe`,
`"args": ["-m", "mcp_admin"]` and `"env": {"PYTHONPATH": "<repo>\\backend"}`.

Without sign-in, HTTP mode lets anyone who can reach the port act as the store admin, so it only listens on
127.0.0.1 (the command refuses any other `--host`).

## As a connector, with sign-in

Set `KALI_MCP_PUBLIC_URL` to the https address the server is reached at and it becomes a remote connector with
the same OAuth sign-in other connectors have (`auth.py`):

- **Who can connect:** store admin (owner) accounts and staff accounts with an active role. Customer accounts
  are refused. The store itself decides: the email and password go to `/auth/login`, then `/admin/access`.
- **What they can do:** what their account can do in the admin. Each tool call reaches the API as the person
  who signed in, so a staff member's role and branches apply, and every write in the audit log says who made it.
- **Staying connected:** access lasts an hour and renews itself for 30 days. At each renewal the store is asked
  again, so switching a staff account off, or removing its role, ends the connection (and the very next tool
  call already fails).
- **Which apps:** any assistant or agent. Clients register themselves and may return to any https address, to an
  installed app's own link (`cursor://`, `vscode://`...), or to this computer. Asking gets an app nothing by itself:
  someone with an admin or staff account still signs in on the store's page, which names the app and where it
  returns to, and shows a caution when it is not Claude or ChatGPT. Set `KALI_MCP_REDIRECT_HOSTS` to a
  comma-separated list of hosts to limit which apps may ask; a refused app is named in the service's log.

In production it is the `mcp` service in `docker-compose.yml`, published by the gateway at `{PUBLIC_ORIGIN}/mcp`.
In claude.ai: Settings > Connectors > Add custom connector, and enter that address. In ChatGPT: add it as a custom
connector (app) with the same address and OAuth as the authentication. Any other agent that supports remote MCP
servers with OAuth works the same way. A sign-in page opens; sign in with an admin or staff account.

To end every connection at once, stop the service and delete its volume (`kali_mcp`); people then connect again.

## Configuration

| Variable | Default | |
| --- | --- | --- |
| `KALI_MCP_API_URL` | `http://localhost:8000/api/v1` | API to administer |
| `KALI_MCP_ADMIN_EMAIL` / `KALI_MCP_ADMIN_PASSWORD` | `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `backend/.env` | Admin login |
| `KALI_MCP_ADMIN_TOKEN` | | A bearer token to use instead of logging in |
| `KALI_MCP_AUDIT_LOG` | `backend/mcp_audit.log` | JSON-lines log of every write; empty disables it |
| `KALI_MCP_PUBLIC_URL` | | The https address of the server. Setting it switches sign-in on |
| `KALI_MCP_SECRET_KEY` | `SECRET_KEY` from `backend/.env` | The store's signing key, to act as the signed-in person |
| `KALI_MCP_AUTH_DB` | `backend/mcp_auth.db` | Registered clients and sign-ins (tokens stored as hashes) |
| `KALI_MCP_REDIRECT_HOSTS` | `*` (any app) | Hosts a client may send people back to, comma-separated, to limit which apps may ask |

## Tools (53)

| Area | Tools |
| --- | --- |
| Products & catalog | `list_products` `get_product` `create_product` `update_product` `delete_product` `create_variant` `update_variant` `delete_variant` `set_stock` `low_stock_report` `list_product_images` `add_product_image` `delete_product_image` `reorder_product_images` |
| Orders & fulfilment | `list_orders` `get_order` `update_order_status` `get_shipping_rates` `buy_shipping_label` `sales_report` |
| Storefront content (banners, offers, announcements, categories, brands, journal, stores, faq, pages) | `content_schema` `list_content` `get_content` `create_content` `update_content` `delete_content` `reorder_content` |
| Media | `upload_media` (local path or URL) `list_media` `delete_media` |
| Settings | `list_settings` `update_setting` (merges into object settings) |
| Analytics | `analytics_summary` |
| Customers & inbox | `list_customers` `get_customer` `set_customer_active` `list_contact_messages` `set_message_status` `list_subscribers` `export_subscribers` |
| Promotions, VIP, returns, reviews | `list_discounts` `create_discount` `update_discount` `delete_discount` `list_gift_cards` `issue_gift_card` `set_gift_card_active` `order_gift_cards` `list_memberships` `grant_membership` `end_membership` `list_returns` `update_return` `list_reviews` `moderate_review` `delete_review` |
| Audit | `recent_admin_actions` |

## Safety

- Deletes, bulk stock changes, settings changes, and anything that emails a customer or spends money
  (order status, shipping labels, gift cards, returns, blocking accounts) first return
  `status: "confirmation_required"` with a preview and change nothing. They act only when called again
  with `confirm=true`, and the server instructions tell the AI to ask the user before doing that.
- `update_product` and `update_variant` change only the fields given (`PATCH`). They never touch
  variants or stock, so an edit can't retire shades or overwrite a stock decrement from a concurrent checkout.
- Every write, including failed ones, is appended to the audit log.

## Tests

`pytest tests/test_mcp_admin.py` drives the tools against the real app in-process.
`pytest tests/test_mcp_auth.py` walks the whole sign-in flow: who is let in, who is refused, and that each
person acts with their own permissions.
