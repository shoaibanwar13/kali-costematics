"""Areas 3 and 4: storefront content (nine types behind one set of tools) and the media library."""
from pathlib import Path
from typing import Any, Literal

import httpx
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from pydantic import BaseModel, ValidationError

from app.schemas import (AnnouncementIn, BannerIn, BrandIn, CategoryIn, ContentPageIn, FaqIn, JournalArticleIn, OfferIn,
                         StoreIn)

from ..client import AdminAPI
from ..common import DESTRUCTIVE, READ, WRITE, confirmation, done, items, pick

# "brands" are Kali's own label (is_own=true) and the other brands it stocks; a product's brand is set with update_product.
ContentType = Literal["banners", "offers", "announcements", "categories", "brands", "journal", "stores", "faq", "pages"]
SCHEMAS: dict[str, type[BaseModel]] = {"banners": BannerIn, "offers": OfferIn, "announcements": AnnouncementIn,
                                       "categories": CategoryIn, "brands": BrandIn, "journal": JournalArticleIn, "stores": StoreIn,
                                       "faq": FaqIn, "pages": ContentPageIn}
# The field each type is best recognised by in a list.
TITLES = {"banners": "headline", "offers": "title", "announcements": "text", "categories": "name", "brands": "name", "journal": "title",
          "stores": "name", "faq": "question", "pages": "title"}
MAX_REMOTE_IMAGE = 15 * 1024 * 1024


def validated(content_type: str, fields: dict) -> dict:
    """Checks a payload against the API's own schema first, so the model gets field-level errors it can fix."""
    try: return SCHEMAS[content_type].model_validate(fields).model_dump(mode="json")
    except ValidationError as exc:
        problems = "; ".join(f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors())
        raise ToolError(f"Invalid {content_type} fields. {problems}") from exc


def register(mcp: FastMCP, api: AdminAPI) -> None:

    async def find(content_type: str, row_id: int) -> dict:
        row = next((r for r in await api.get(f"/admin/{content_type}") if r["id"] == row_id), None)
        if not row: raise ToolError(f"No {content_type} row with id {row_id}")
        return row

    @mcp.tool(annotations=READ)
    async def content_schema(content_type: ContentType) -> dict:
        """The fields (with types, limits and defaults) a content type accepts. Check this before create_content."""
        return SCHEMAS[content_type].model_json_schema()

    @mcp.tool(annotations=READ)
    async def list_content(content_type: ContentType, active_only: bool = False) -> dict:
        """List banners, offers, announcements, categories, brands, journal articles, stores, FAQ entries or pages in display
        order, including scheduled and expired rows (see starts_at/ends_at)."""
        rows = await api.get(f"/admin/{content_type}")
        if active_only: rows = [r for r in rows if r.get("active")]
        title = TITLES[content_type]
        return items([{**pick(r, "id", "slug", "sort", "active", "starts_at", "ends_at"), title: r.get(title)} for r in rows])

    @mcp.tool(annotations=READ)
    async def get_content(content_type: ContentType, id: int) -> dict:
        """One content row with every field."""
        return await find(content_type, id)

    @mcp.tool(annotations=WRITE)
    async def create_content(content_type: ContentType, fields: dict[str, Any]) -> dict:
        """Create a content row. `fields` follows content_schema(content_type). Colours are hex (#rrggbb), routes are
        site paths like /shop/lips or https URLs, and starts_at/ends_at (ISO timestamps) schedule it. Create with
        active=false to stage it without publishing."""
        return done("create_content", await api.post(f"/admin/{content_type}", validated(content_type, fields)))

    @mcp.tool(annotations=WRITE)
    async def update_content(content_type: ContentType, id: int, changes: dict[str, Any]) -> dict:
        """Change only the given fields of a content row; everything else is kept. Use active=false to unpublish."""
        if not changes: raise ToolError("No changes given")
        current = await find(content_type, id)
        known = SCHEMAS[content_type].model_fields
        if unknown := sorted(set(changes) - set(known)): raise ToolError(f"Unknown {content_type} fields: {', '.join(unknown)}")
        merged = {**{k: v for k, v in current.items() if k in known}, **changes}
        return done("update_content", await api.put(f"/admin/{content_type}/{id}", validated(content_type, merged)))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_content(content_type: ContentType, id: int, confirm: bool = False) -> dict:
        """Permanently delete a content row. Unpublishing (update_content active=false) is reversible. Requires confirm=true."""
        row = await find(content_type, id)
        if not confirm:
            title = TITLES[content_type]
            return confirmation("delete_content", {"type": content_type, **pick(row, "id", "slug", "active"), title: row.get(title)},
                                "Deletion is permanent; active=false only hides it.")
        await api.delete(f"/admin/{content_type}/{id}")
        return done("delete_content", {"type": content_type, "deleted": id})

    @mcp.tool(annotations=WRITE)
    async def reorder_content(content_type: ContentType, ids: list[int]) -> dict:
        """Set display order: ids first to last. Rows not listed keep their current sort value."""
        rows = await api.post(f"/admin/{content_type}/reorder", {"ids": ids})
        return done("reorder_content", [pick(r, "id", "slug", "sort") for r in rows])

    @mcp.tool(annotations=WRITE)
    async def upload_media(source: str, alt: str = "") -> dict:
        """Upload an image (JPEG, PNG, WebP, AVIF or GIF) to the media library from a local file path or an
        http(s) URL. Returns the hosted `url` to use in products, banners and pages."""
        if source.startswith(("http://", "https://")):
            async with httpx.AsyncClient(follow_redirects=True, timeout=60) as fetcher:
                try: response = await fetcher.get(source)
                except httpx.HTTPError as exc: raise ToolError(f"Could not download {source}: {exc}") from exc
            if response.status_code != 200: raise ToolError(f"Could not download {source}: HTTP {response.status_code}")
            content = response.content; name = Path(httpx.URL(source).path).name or "image"
        else:
            path = Path(source).expanduser()
            if not path.is_file(): raise ToolError(f"No file at {path}")
            content = path.read_bytes(); name = path.name
        if len(content) > MAX_REMOTE_IMAGE: raise ToolError("Image is larger than 15 MB")
        asset = await api.request("POST", "/admin/media", files={"file": (name, content, "application/octet-stream")}, data={"alt": alt})
        return done("upload_media", pick(asset, "id", "url", "filename", "content_type", "size_bytes", "alt"))

    @mcp.tool(annotations=READ)
    async def list_media(page: int = 1, limit: int = 50) -> dict:
        """Media library, newest first."""
        rows = await api.get("/admin/media", page=page, limit=limit)
        return items([pick(r, "id", "url", "filename", "content_type", "size_bytes", "alt", "created_at") for r in rows], page=page)

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_media(id: int, confirm: bool = False) -> dict:
        """Delete an uploaded file. Pages, products or banners that still use its URL will show a broken image.
        Requires confirm=true."""
        if not confirm:
            asset = None; page = 1
            while asset is None:
                rows = await api.get("/admin/media", page=page, limit=200)
                asset = next((r for r in rows if r["id"] == id), None)
                if len(rows) < 200: break
                page += 1
            if not asset: raise ToolError(f"No media asset with id {id}")
            return confirmation("delete_media", pick(asset, "id", "url", "filename"),
                                "Anything still referencing this URL will show a broken image.")
        await api.delete(f"/admin/media/{id}")
        return done("delete_media", {"deleted": id})
