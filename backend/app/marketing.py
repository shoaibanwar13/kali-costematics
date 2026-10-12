"""Ad pixels: Meta (Facebook and Instagram) and TikTok.

Three parts, each useful without the next:

1. The pixels in the website. The store's pixel IDs (Settings > Ad pixels) reach the website through /app/config;
   the website loads each platform's script and reports shopping events (see app/lib/pixels.ts).
2. Purchases reported from the server (Meta's Conversions API, TikTok's Events API). A browser can block a pixel;
   the server cannot be blocked, and it sends the same event id as the browser so the platform counts the sale
   once. This needs each platform's access token in the environment (META_CAPI_TOKEN, TIKTOK_EVENTS_TOKEN).
3. A product feed (/feeds/catalog.xml) both platforms can read as a catalogue, for ads that show a shopper the
   products they looked at. Its ids are the same ones the events carry. Both catalogues take JPEG or PNG
   pictures only, so the store's WebP pictures are offered to them as JPEG copies (/feeds/images/...).

Privacy: a purchase is only reported from the server when the shopper's browser had the pixels running (no
Do Not Track, and consent given when the store asks for it): checkout then carries a `marketing` part, and
without one nothing is sent. Email, phone and name are sent only as SHA-256 hashes, which is what both
platforms require. A failure here never touches an order.
"""
import hashlib
import logging
import os
import re
import tempfile
import time
from pathlib import Path
from typing import Annotated, Any
from urllib.parse import quote
from xml.sax.saxutils import escape

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from . import defaults
from .config import get_settings
from .content import media_base, setting
from .database import SessionLocal, get_db
from .models import Order, Product, User
from .money import to_amount
from .security import admin_user

log = logging.getLogger(__name__)
marketing_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

META_ID = re.compile(r"^\d{8,20}$")
TIKTOK_ID = re.compile(r"^[A-Z0-9]{10,40}$")


# --- settings ------------------------------------------------------------------------------------------------

def cfg(db: Session) -> dict:
    return {**defaults.MARKETING, **(setting(db, "marketing", {}) or {})}


def pixel_ids(settings: dict) -> tuple[str | None, str | None]:
    """The two pixel ids, each only when it looks like one (so a typo cannot inject anything into the page)."""
    meta = str(settings.get("meta_pixel_id") or "").strip()
    tiktok = str(settings.get("tiktok_pixel_id") or "").strip().upper()
    return (meta if META_ID.fullmatch(meta) else None), (tiktok if TIKTOK_ID.fullmatch(tiktok) else None)


def public(db: Session) -> dict:
    """What the website needs. Pixel ids are public by nature: they are in every page that carries a pixel."""
    settings = cfg(db)
    meta, tiktok = pixel_ids(settings)
    return {"meta_pixel_id": meta, "tiktok_pixel_id": tiktok, "require_consent": bool(settings.get("require_consent", False))}


def currency(db: Session) -> str:
    return str((setting(db, "commerce", defaults.COMMERCE) or {}).get("currency") or "USD").upper()[:3]


# --- what the platforms want -----------------------------------------------------------------------------------

def sha(value: str | None) -> str | None:
    text = (value or "").strip().lower()
    return hashlib.sha256(text.encode()).hexdigest() if text else None


def phone_digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "").lstrip("0")


def client_ip(request: Request) -> str:
    """The shopper's address. Behind the gateway (or the website's /api rewrite) it arrives as X-Forwarded-For."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "")


def context_from(request: Request, sent) -> dict:
    """What the browser's own pixels know this shopper by, so the server's event is matched to the same person
    and ad click. `sent` is the `marketing` part of a checkout; None means the browser had no pixels running
    (blocked, or not agreed to), and then nothing is kept and nothing is reported."""
    if sent is None: return {}
    cookies = request.cookies
    pick = lambda name, cookie, size: (getattr(sent, name, None) or cookies.get(cookie) or "")[:size]
    return {"ip": client_ip(request), "user_agent": request.headers.get("user-agent", "")[:500],
            "url": (sent.url or request.headers.get("referer") or "")[:500], "fbp": pick("fbp", "_fbp", 200), "fbc": pick("fbc", "_fbc", 300),
            "ttp": pick("ttp", "_ttp", 200), "ttclid": pick("ttclid", "ttclid", 300)}


def order_contents(order: Order) -> list[dict]:
    """The products on the order, by the same ids the catalogue feed uses (the variant's SKU)."""
    return [{"id": item.sku or str(item.product_id), "quantity": item.quantity, "price": item.unit_price, "name": item.product_name}
            for item in order.items if item.kind == "product"]


def meta_purchase(order: Order, context: dict, code: str, test_code: str = "") -> dict:
    address = order.shipping_address or {}
    user = {"em": [sha(order.email)], "ph": [sha(phone_digits(order.phone))] if phone_digits(order.phone) else None,
            "fn": [sha(address.get("first_name"))], "ln": [sha(address.get("last_name"))],
            "ct": [sha(re.sub(r"\s", "", str(address.get("city") or "")))], "zp": [sha(re.sub(r"\s", "", str(address.get("postal_code") or "")))],
            "country": [sha(str(address.get("country") or "")[:2])], "external_id": [sha(str(order.user_id))] if order.user_id else None,
            "client_ip_address": context.get("ip") or None, "client_user_agent": context.get("user_agent") or None,
            "fbp": context.get("fbp") or None, "fbc": context.get("fbc") or None}
    contents = order_contents(order)
    event = {"event_name": "Purchase", "event_time": int(time.time()), "event_id": order.number, "action_source": "website",
             "event_source_url": context.get("url") or None,
             "user_data": {key: value for key, value in user.items() if value and value != [None]},
             "custom_data": {"currency": code, "value": to_amount(order.total_cents), "order_id": order.number, "content_type": "product",
                             "contents": [{"id": c["id"], "quantity": c["quantity"], "item_price": c["price"]} for c in contents],
                             "num_items": sum(c["quantity"] for c in contents)}}
    body: dict[str, Any] = {"data": [{key: value for key, value in event.items() if value is not None}]}
    if test_code: body["test_event_code"] = test_code
    return body


def tiktok_purchase(order: Order, context: dict, code: str, pixel: str, test_code: str = "") -> dict:
    digits = phone_digits(order.phone)
    user = {"email": sha(order.email), "phone": sha(f"+{digits}") if digits else None, "external_id": sha(str(order.user_id)) if order.user_id else None,
            "ttclid": context.get("ttclid") or None, "ttp": context.get("ttp") or None, "ip": context.get("ip") or None,
            "user_agent": context.get("user_agent") or None}
    contents = order_contents(order)
    event = {"event": "CompletePayment", "event_time": int(time.time()), "event_id": order.number,
             "user": {key: value for key, value in user.items() if value},
             "properties": {"currency": code, "value": to_amount(order.total_cents), "order_id": order.number, "content_type": "product",
                            "contents": [{"content_id": c["id"], "content_name": c["name"], "quantity": c["quantity"], "price": c["price"]} for c in contents]},
             "page": {"url": context.get("url") or get_settings().public_url}}
    body: dict[str, Any] = {"event_source": "web", "event_source_id": pixel, "data": [event]}
    if test_code: body["test_event_code"] = test_code
    return body


# --- sending ---------------------------------------------------------------------------------------------------

def post(url: str, **kwargs) -> httpx.Response:
    """The one place a request leaves for an ad platform (tests replace it)."""
    return httpx.post(url, timeout=10, **kwargs)


def send_meta(pixel: str, body: dict) -> tuple[bool, str]:
    env = get_settings()
    try:
        # The token travels in the body, never in the address, so it cannot end up in a log line.
        response = post(f"{env.meta_graph_url.rstrip('/')}/{pixel}/events", json={**body, "access_token": env.meta_capi_token.strip()})
        answer = response.json() if response.content else {}
    except (httpx.HTTPError, ValueError) as error:
        return False, f"could not reach Meta ({type(error).__name__})"
    if response.status_code == 200 and answer.get("events_received"): return True, f"accepted ({answer['events_received']} event)"
    problem = (answer.get("error") or {}) if isinstance(answer, dict) else {}
    return False, f"Meta answered {response.status_code}: {str(problem.get('message') or 'not accepted')[:160]}"


def send_tiktok(body: dict) -> tuple[bool, str]:
    env = get_settings()
    try:
        response = post(env.tiktok_events_url, json=body, headers={"Access-Token": env.tiktok_events_token.strip(), "Content-Type": "application/json"})
        answer = response.json() if response.content else {}
    except (httpx.HTTPError, ValueError) as error:
        return False, f"could not reach TikTok ({type(error).__name__})"
    if response.status_code == 200 and isinstance(answer, dict) and answer.get("code") == 0: return True, "accepted"
    return False, f"TikTok answered {response.status_code}: {str((answer or {}).get('message') or 'not accepted')[:160]}"


def send_purchase(order_id: int, context: dict) -> None:
    """Reports a placed order to each connected platform. Runs after the response; never raises."""
    if not context: return  # the shopper's browser had no pixels running: nothing is reported for them
    env = get_settings()
    with SessionLocal() as db:
        try:
            settings = cfg(db)
            if not settings.get("server_events", True): return
            order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == order_id))
            if not order: return
            meta, tiktok = pixel_ids(settings)
            code = currency(db)
            if meta and env.meta_capi_token.strip():
                ok, detail = send_meta(meta, meta_purchase(order, context, code, str(settings.get("meta_test_event_code") or "").strip()))
                if not ok: log.warning("Meta purchase event for %s was not accepted: %s", order.number, detail)
            if tiktok and env.tiktok_events_token.strip():
                ok, detail = send_tiktok(tiktok_purchase(order, context, code, tiktok, str(settings.get("tiktok_test_event_code") or "").strip()))
                if not ok: log.warning("TikTok purchase event for %s was not accepted: %s", order.number, detail)
        except Exception:  # noqa: BLE001 -- reporting a sale to an ad platform must never disturb the sale
            log.exception("Reporting order %s to the ad platforms failed", order_id)


# --- the catalogue feed --------------------------------------------------------------------------------------

# What Meta's and TikTok's catalogues accept as a product picture.
FEED_FORMATS = (".jpg", ".jpeg", ".png")
# Pictures the store keeps in another format, which the feed offers as JPEG copies.
CONVERTED = (".webp", ".avif", ".gif", ".bmp", ".tif", ".tiff")
JPEG_COPIES = Path(tempfile.gettempdir()) / "kali-feed-images"


def picture_link(path: str, request: Request) -> str:
    """A product picture's full address for the feed. An ad platform needs https: the media host when one is
    set, else the store's public address (the gateway serves /media and /api there), else whatever this request
    used. A picture the store keeps itself in a format the catalogues refuse is linked as its JPEG copy."""
    if path.startswith("http"): return path
    env = get_settings()
    site = env.public_url.rstrip("/")
    if env.media_url_base: return f"{env.media_url_base.rstrip('/')}/{path.lstrip('/')}"
    public = site.startswith("https://")
    if path.startswith("/media/") and path.lower().endswith(CONVERTED):
        api = f"{site if public else str(request.base_url).rstrip('/')}{env.api_prefix}"
        return f"{api}/feeds/images/{quote(path[len('/media/'):])}.jpg"
    return f"{site if public else media_base(request)}/{path.lstrip('/')}"


def feed_items(db: Session, request: Request) -> list[str]:
    rows = []
    site, code = get_settings().public_url.rstrip("/"), currency(db)
    products = db.scalars(select(Product).where(Product.active.is_(True), Product.kind == "product").order_by(Product.sort, Product.id)).all()
    absolute = lambda path: picture_link(path, request)
    for product in products:
        variants = product.live_variants
        picture = product.image_url or (product.images[0].url if product.images else None)
        if not variants or not picture: continue
        brand = product.brand.name if product.brand else "Kali Cosmetics"
        for variant in variants:
            price = to_amount(variant.price_cents if variant.price_cents is not None else product.price_cents)
            was = product.old_price if product.old_price and product.old_price > price else None
            named = len(variants) > 1 and variant.name and variant.name.lower() != "default"
            title = f"{product.name} - {variant.name}" if named else product.name
            fields = {
                "g:id": variant.sku, "g:item_group_id": str(product.id), "g:title": title[:150],
                "g:description": (product.description or product.name)[:5000], "g:link": f"{site}/product/{product.slug}",
                "g:image_link": absolute(variant.image_url or picture), "g:availability": "in stock" if variant.stock > 0 else "out of stock",
                "g:condition": "new", "g:brand": brand, "g:product_type": product.category,
                "g:price": f"{was if was else price:.2f} {code}",
            }
            if was: fields["g:sale_price"] = f"{price:.2f} {code}"
            if named and variant.shade_hex: fields["g:color"] = variant.name[:100]
            elif named: fields["g:size"] = variant.name[:100]
            rows.append("<item>" + "".join(f"<{tag}>{escape(str(value))}</{tag}>" for tag, value in fields.items()) + "</item>")
    return rows


@marketing_router.get("/feeds/catalog.xml", include_in_schema=False)
def catalog_feed(request: Request, db: Db):
    """Every product on sale, one entry per shade or size, in the feed format Meta and TikTok catalogues read."""
    site = get_settings().public_url.rstrip("/")
    items = feed_items(db, request)
    body = ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>'
            f"<title>Kali Cosmetics</title><link>{escape(site)}</link><description>Kali Cosmetics catalogue</description>"
            + "".join(items) + "</channel></rss>")
    return Response(body, media_type="application/xml", headers={"Cache-Control": "public, max-age=1800"})


@marketing_router.get("/feeds/images/{path:path}", include_in_schema=False)
def feed_image(path: str):
    """One of the store's own pictures as a JPEG, for the catalogues (`<path under /media>.jpg`). Made once and
    kept until the picture changes. It shows nothing /media does not already show."""
    if not path.lower().endswith(".jpg"): raise HTTPException(404, "Not found")
    root = Path(get_settings().media_dir).resolve()
    source = (root / path[:-len(".jpg")]).resolve()
    if root not in source.parents or source.suffix.lower() not in CONVERTED or not source.is_file(): raise HTTPException(404, "Not found")
    stamp = source.stat()
    copy = JPEG_COPIES / f"{hashlib.sha1(f'{source}:{stamp.st_mtime_ns}:{stamp.st_size}'.encode()).hexdigest()}.jpg"
    if not copy.is_file():
        try:
            with Image.open(source) as opened:
                picture = ImageOps.exif_transpose(opened).convert("RGBA")
                # JPEG has no transparency: a see-through background becomes white, as it looks on the site.
                flat = Image.new("RGB", picture.size, (255, 255, 255))
                flat.paste(picture, mask=picture.getchannel("A"))
            JPEG_COPIES.mkdir(parents=True, exist_ok=True)
            # Written beside its final name, then moved: two requests at once never serve half a file.
            part = copy.with_name(f"{copy.stem}.{os.getpid()}.{time.monotonic_ns()}.part")
            flat.save(part, "JPEG", quality=90, optimize=True)
            part.replace(copy)
        except (UnidentifiedImageError, OSError, ValueError):
            raise HTTPException(404, "Not found") from None
    return FileResponse(copy, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


# --- admin -----------------------------------------------------------------------------------------------------

@marketing_router.get("/admin/marketing")
def admin_marketing(request: Request, db: Db, _: User = Depends(admin_user)):
    """What is connected. Never returns a token: only whether each one is set."""
    env, settings = get_settings(), cfg(db)
    meta, tiktok = pixel_ids(settings)
    typed_meta, typed_tiktok = str(settings.get("meta_pixel_id") or "").strip(), str(settings.get("tiktok_pixel_id") or "").strip()
    site = env.public_url.rstrip("/")
    return {"meta": {"pixel_id": meta, "id_looks_wrong": bool(typed_meta) and not meta, "server_token_set": bool(env.meta_capi_token.strip())},
            "tiktok": {"pixel_id": tiktok, "id_looks_wrong": bool(typed_tiktok) and not tiktok, "server_token_set": bool(env.tiktok_events_token.strip())},
            "server_events": bool(settings.get("server_events", True)), "require_consent": bool(settings.get("require_consent", False)),
            "feed_url": f"{site}{env.api_prefix}/feeds/catalog.xml", "feed_items": len(feed_items(db, request)),
            "address_is_public": site.startswith("https://")}


@marketing_router.post("/admin/marketing/test")
def admin_marketing_test(request: Request, db: Db, _: User = Depends(admin_user)):
    """Sends one test page view from the server to each connected platform and says what each answered. With a
    test code saved in the settings it shows up under Test Events in the platform's own tools."""
    env, settings = get_settings(), cfg(db)
    meta, tiktok = pixel_ids(settings)
    stamp, site = int(time.time()), env.public_url.rstrip("/")
    forwarded = client_ip(request)
    agent = request.headers.get("user-agent", "")[:500]
    result: dict[str, dict] = {}
    if not meta: result["meta"] = {"ok": False, "detail": "No Meta pixel id saved"}
    elif not env.meta_capi_token.strip(): result["meta"] = {"ok": False, "detail": "META_CAPI_TOKEN is not set on the server"}
    else:
        body: dict[str, Any] = {"data": [{"event_name": "PageView", "event_time": stamp, "event_id": f"kali-test-{stamp}", "action_source": "website",
                                         "event_source_url": site, "user_data": {"client_ip_address": forwarded or "127.0.0.1", "client_user_agent": agent or "Kali test"}}]}
        if str(settings.get("meta_test_event_code") or "").strip(): body["test_event_code"] = str(settings["meta_test_event_code"]).strip()
        ok, detail = send_meta(meta, body)
        result["meta"] = {"ok": ok, "detail": detail}
    if not tiktok: result["tiktok"] = {"ok": False, "detail": "No TikTok pixel id saved"}
    elif not env.tiktok_events_token.strip(): result["tiktok"] = {"ok": False, "detail": "TIKTOK_EVENTS_TOKEN is not set on the server"}
    else:
        body = {"event_source": "web", "event_source_id": tiktok,
                "data": [{"event": "Pageview", "event_time": stamp, "event_id": f"kali-test-{stamp}", "user": {"ip": forwarded or "127.0.0.1", "user_agent": agent or "Kali test"},
                          "page": {"url": site}}]}
        if str(settings.get("tiktok_test_event_code") or "").strip(): body["test_event_code"] = str(settings["tiktok_test_event_code"]).strip()
        ok, detail = send_tiktok(body)
        result["tiktok"] = {"ok": ok, "detail": detail}
    return result
