import hashlib
import json
import secrets
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Annotated, Any
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import defaults
from .config import get_settings
from .database import get_db
from .models import (Announcement, AppSetting, Banner, Brand, Category, ContentPage, FaqEntry, JournalArticle,
                     MediaAsset, Offer, Product, ProductImage, Store, User, now)
from .schemas import (AnnouncementIn, AnnouncementOut, BannerIn, BannerOut, BrandIn, BrandOut, CategoryIn, CategoryOut,
                      ConfigOut, ContentPageCardOut, ContentPageIn, ContentPageOut, FaqIn, FaqOut, HomeOut,
                      JournalArticleIn, JournalArticleOut, JournalCardOut, MediaOut, OfferIn, OfferOut,
                      ProductImageAltIn, ProductImageIn, ProductImageOut, ProductOut, RailOut, ReorderIn, SettingIn, SettingOut,
                      StoreIn, StoreOut)
from .security import admin_user

content_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

IMAGE_KEYS = {"image_url", "url", "hero_image_url", "update_url", "logo_url"}
IMAGE_EXTENSIONS = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/avif": ".avif", "image/gif": ".gif"}
RAIL_FILTERS = {"new": Product.is_new.is_(True), "bestsellers": Product.is_bestseller.is_(True), "featured": Product.badge.is_not(None)}


def live(stmt, model):
    moment = now()
    return stmt.where(model.active.is_(True), or_(model.starts_at.is_(None), model.starts_at <= moment),
                      or_(model.ends_at.is_(None), model.ends_at > moment)).order_by(model.sort, model.id)


def setting(db: Session, key: str, fallback: Any = None) -> Any:
    row = db.scalar(select(AppSetting).where(AppSetting.key == key))
    if row is None or row.value is None: return fallback
    if isinstance(fallback, dict) and isinstance(row.value, dict): return {**fallback, **row.value}
    if fallback is not None and not isinstance(row.value, type(fallback)) and not isinstance(fallback, bool): return fallback
    return row.value


def bump_version(db: Session) -> None:
    row = db.scalar(select(AppSetting).where(AppSetting.key == "content.version"))
    if row: row.value = int(row.value or 0) + 1
    else: db.add(AppSetting(key="content.version", value=1, group="system"))


def media_base(request: Request) -> str:
    configured = get_settings().media_url_base
    if configured: return configured.rstrip("/")
    # Behind the website's /api rewrite (one public origin for site + API), the Host we see is the proxy's
    # upstream (127.0.0.1:8000); the host the client actually used arrives as X-Forwarded-Host. Honouring it
    # only changes the links in that client's own response.
    # Only one of this store's own hosts is trusted, so a forged header can never poison a shared cache.
    forwarded = request.headers.get("x-forwarded-host", "").split(",")[0].strip()
    if forwarded and trusted_public_host(forwarded):
        return f"{request.url.scheme}://{forwarded}"
    return str(request.base_url).rstrip("/")


def trusted_public_host(host: str) -> bool:
    """A host the store is actually served on: ALLOWED_HOSTS ("*" only exists in development), or the host of
    PUBLIC_URL / a FRONTEND_ORIGINS entry."""
    if "/" in host or " " in host or "@" in host: return False
    env = get_settings()
    if "*" in env.host_list: return True
    name = host.rsplit(":", 1)[0].lower() if host.count(":") == 1 else host.lower()
    allowed = {h.lower() for h in env.host_list}
    for origin in [*env.cors_origins, env.public_url]:
        parsed = urlparse(origin)
        if parsed.hostname: allowed.add(parsed.hostname.lower())
    return name in allowed


def abs_url(base: str, value: str | None) -> str | None:
    if not value or value.startswith(("http://", "https://", "data:")): return value
    return f"{base}{value if value.startswith('/') else '/' + value}"


def absolutise(node: Any, base: str) -> Any:
    """Rewrites every image key in a serialised payload to an absolute URL.

    The database stores `/media/...`, which a phone on the LAN cannot resolve. `request.base_url`
    is by definition an origin the caller already reached, so deriving from it means no
    per-developer configuration and no broken images behind a reverse proxy."""
    if isinstance(node, dict):
        return {key: (abs_url(base, value) if key in IMAGE_KEYS and isinstance(value, str) else absolutise(value, base))
                for key, value in node.items()}
    if isinstance(node, list): return [absolutise(item, base) for item in node]
    return node


def cached(request: Request, response: Response, payload: Any, base: str, seconds: int) -> Any:
    data = absolutise(payload, base)
    tag = f'W/"{hashlib.md5(json.dumps(data, separators=(",", ":"), default=str).encode()).hexdigest()}"'
    response.headers["Cache-Control"] = f"public, max-age={seconds}"
    # Media links are built from the (trusted) forwarded host, so a shared cache must key on it too.
    response.headers["Vary"] = "X-Forwarded-Host"
    response.headers["ETag"] = tag
    if request.headers.get("If-None-Match") == tag:
        return Response(status_code=304, headers={"ETag": tag, "Cache-Control": f"public, max-age={seconds}"})
    return data


def rail(db: Session, spec: dict) -> RailOut:
    stmt = select(Product).where(Product.active.is_(True)); source = str(spec.get("source", "featured"))
    if source.startswith("category:"): stmt = stmt.where(func.lower(Product.category) == source.split(":", 1)[1].lower())
    elif source.startswith("brand:"): stmt = stmt.where(Product.brand_id.in_(select(Brand.id).where(Brand.slug == source.split(":", 1)[1].lower())))
    elif source in RAIL_FILTERS: stmt = stmt.where(RAIL_FILTERS[source])
    rows = db.scalars(stmt.order_by(Product.sort, Product.id).limit(min(int(spec.get("limit", 8)), 40))).all()
    return RailOut(key=str(spec.get("key", source)), eyebrow=str(spec.get("eyebrow", "")), title=str(spec.get("title", "")),
                   route=str(spec.get("route", "/shop")), products=[ProductOut.model_validate(row) for row in rows])


@content_router.get("/app/config")
def app_config(db: Db, request: Request, response: Response, locale: str | None = Query(None, max_length=10)):
    """`locale=fr` layers the `strings.fr` setting over the base strings (clients ship full translations;
    this is for merchants overriding individual keys)."""
    env = get_settings()
    flags = dict(defaults.FLAGS, **(setting(db, "flags", {}) or {}))
    flags["stripe_enabled"] = bool(env.stripe_secret_key and env.stripe_publishable_key) and bool(flags.get("stripe_enabled", True))
    flags["shipping_enabled"] = bool(env.easypost_api_key)
    # The AI try-on for bags and jewellery needs the store's Leonardo key (and the merchant's switch).
    from .ai_tryon import available as ai_tryon_available
    flags["ai_tryon_enabled"] = ai_tryon_available(db)
    # Google sign-in shows once the web client ID is configured (and the merchant has not switched it off).
    flags["google_login_enabled"] = bool(env.google_web_client_id.strip()) and bool(flags.get("google_login_enabled", True))
    from .advisor import advisor_enabled
    flags["advisor_enabled"] = advisor_enabled() and bool(flags.get("advisor_enabled", True))
    # WhatsApp: the chat button needs the store's number; order updates need the Cloud API connected too.
    from .whatsapp import public as whatsapp_public
    chat = whatsapp_public(db)
    flags["whatsapp_chat_enabled"] = bool(chat["link"])
    flags["whatsapp_updates_enabled"] = chat["order_updates"]
    from .marketing import public as marketing_public
    payments = dict(defaults.PAYMENTS, **(setting(db, "payments", {}) or {}))
    payments["stripe_publishable_key"] = env.stripe_publishable_key or None
    payload = ConfigOut(
        theme=setting(db, "theme", defaults.THEME), flags=flags,
        commerce=setting(db, "commerce", defaults.COMMERCE) | {"shipping": setting(db, "shipping", defaults.SHIPPING)},
        tabs=setting(db, "tabs", defaults.TABS), nav=setting(db, "nav", defaults.NAV),
        # site_url lets the apps build share links (referrals) to the real storefront; PUBLIC_URL unless overridden.
        links={"site_url": env.public_url.rstrip("/"), **setting(db, "links", defaults.LINKS),
               "whatsapp": {"link": chat["link"], "prefill": chat["prefill"], "product_prefill": chat["product_prefill"]}}, search=setting(db, "search", defaults.SEARCH),
        strings={**setting(db, "strings", defaults.STRINGS), **((setting(db, f"strings.{locale}", {}) or {}) if locale else {})}, payments=payments,
        shade_finder=setting(db, "shade_finder", defaults.SHADE_FINDER),
        # `minis.credit_days`: how long the credit toward the full size lasts, so the clients can say so.
        product={"perks": setting(db, "product.perks", defaults.PRODUCT_PERKS),
                 "minis": {key: {**defaults.MINIS, **(setting(db, "minis", {}) or {})}[key] for key in ("enabled", "credit_days")}},
        version=setting(db, "version", defaults.VERSION), content_version=int(setting(db, "content.version", 0) or 0),
        loyalty=public_loyalty(setting(db, "loyalty", defaults.LOYALTY)),
        marketing=marketing_public(db),
        i18n=setting(db, "i18n", defaults.I18N), currency=setting(db, "currency", defaults.CURRENCY), locale=locale,
        # Public OAuth client IDs (not secrets): the website and the apps ask Google for tokens addressed to them.
        auth={"google_web_client_id": env.google_web_client_id.strip() or None, "google_ios_client_id": env.google_ios_client_id.strip() or None},
    )
    return cached(request, response, payload.model_dump(mode="json"), media_base(request), 300)


def public_loyalty(cfg: dict) -> dict:
    """What shoppers may see of the loyalty rules (everything except internal knobs)."""
    keys = ("enabled", "program_name", "points_per_dollar", "redeem_step", "redeem_value", "max_redeem_ratio",
            "referral_reward_points", "referee_discount_percent", "tiers")
    return {key: cfg.get(key, defaults.LOYALTY.get(key)) for key in keys}


@content_router.get("/app/home")
def app_home(db: Db, request: Request, response: Response):
    payload = HomeOut(
        banners=[BannerOut.model_validate(row) for row in db.scalars(live(select(Banner).where(Banner.placement == "home_hero"), Banner)).all()],
        announcements=[AnnouncementOut.model_validate(row) for row in db.scalars(live(select(Announcement).where(Announcement.placement == "bar"), Announcement)).all()],
        ticker=[AnnouncementOut.model_validate(row) for row in db.scalars(live(select(Announcement).where(Announcement.placement == "ticker"), Announcement)).all()],
        offers=[OfferOut.model_validate(row) for row in db.scalars(live(select(Offer), Offer)).all()],
        categories=[CategoryOut.model_validate(row) for row in db.scalars(live(select(Category), Category)).all()],
        brands=[brand for brand in live_brands(db) if brand.product_count],
        rails=[rail(db, spec) for spec in (setting(db, "home.rails", defaults.HOME_RAILS) or [])],
        journal=[JournalCardOut.model_validate(row) for row in db.scalars(live(select(JournalArticle), JournalArticle).limit(3)).all()],
        content_version=int(setting(db, "content.version", 0) or 0),
    )
    return cached(request, response, payload.model_dump(mode="json"), media_base(request), 60)


@content_router.get("/app/banners", response_model=list[BannerOut])
def app_banners(db: Db, request: Request, placement: str | None = None):
    stmt = select(Banner) if not placement else select(Banner).where(Banner.placement == placement)
    return absolutise([BannerOut.model_validate(row).model_dump(mode="json") for row in db.scalars(live(stmt, Banner)).all()], media_base(request))


@content_router.get("/app/offers", response_model=list[OfferOut])
def app_offers(db: Db, request: Request):
    return absolutise([OfferOut.model_validate(row).model_dump(mode="json") for row in db.scalars(live(select(Offer), Offer)).all()], media_base(request))


@content_router.get("/app/announcements", response_model=list[AnnouncementOut])
def app_announcements(db: Db, placement: str | None = None):
    stmt = select(Announcement) if not placement else select(Announcement).where(Announcement.placement == placement)
    return db.scalars(live(stmt, Announcement)).all()


@content_router.get("/app/categories", response_model=list[CategoryOut])
def app_categories(db: Db, request: Request):
    return absolutise([CategoryOut.model_validate(row).model_dump(mode="json") for row in db.scalars(live(select(Category), Category)).all()], media_base(request))


def live_brands(db: Session) -> list[BrandOut]:
    """Brands shoppers can see, own label first, each with its count of active products."""
    counts = dict(db.execute(select(Product.brand_id, func.count()).where(Product.active.is_(True)).group_by(Product.brand_id)).all())
    rows = sorted(db.scalars(live(select(Brand), Brand)).all(), key=lambda row: (not row.is_own, row.sort, row.id))
    return [BrandOut.model_validate(row).model_copy(update={"product_count": counts.get(row.id, 0)}) for row in rows]


@content_router.get("/app/brands", response_model=list[BrandOut])
def app_brands(db: Db, request: Request):
    return absolutise([brand.model_dump(mode="json") for brand in live_brands(db)], media_base(request))


@content_router.get("/app/brands/{slug}", response_model=BrandOut)
def app_brand(slug: str, db: Db, request: Request):
    brand = next((brand for brand in live_brands(db) if brand.slug == slug.lower()), None)
    if not brand: raise HTTPException(404, "Brand not found")
    return absolutise(brand.model_dump(mode="json"), media_base(request))


@content_router.get("/app/journal")
def app_journal(db: Db, request: Request, page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=50)):
    stmt = live(select(JournalArticle), JournalArticle)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.offset((page - 1) * limit).limit(limit)).all()
    payload = {"items": [JournalCardOut.model_validate(row).model_dump(mode="json") for row in rows],
               "page": page, "pages": -(-total // limit) if total else 0, "total": total}
    return absolutise(payload, media_base(request))


@content_router.get("/app/journal/{slug}", response_model=JournalArticleOut)
def app_journal_detail(slug: str, db: Db, request: Request):
    row = db.scalar(live(select(JournalArticle).where(JournalArticle.slug == slug), JournalArticle))
    if not row: raise HTTPException(404, "Article not found")
    return absolutise(JournalArticleOut.model_validate(row).model_dump(mode="json"), media_base(request))


@content_router.get("/app/stores", response_model=list[StoreOut])
def app_stores(db: Db, request: Request):
    return absolutise([StoreOut.model_validate(row).model_dump(mode="json") for row in db.scalars(live(select(Store), Store)).all()], media_base(request))


@content_router.get("/app/faq", response_model=list[FaqOut])
def app_faq(db: Db, topic: str | None = None):
    stmt = select(FaqEntry) if not topic else select(FaqEntry).where(func.lower(FaqEntry.topic) == topic.lower())
    return db.scalars(live(stmt, FaqEntry)).all()


@content_router.get("/app/pages", response_model=list[ContentPageCardOut])
def app_pages(db: Db):
    return db.scalars(live(select(ContentPage), ContentPage)).all()


@content_router.get("/app/pages/{slug}", response_model=ContentPageOut)
def app_page(slug: str, db: Db, request: Request):
    row = db.scalar(live(select(ContentPage).where(ContentPage.slug == slug), ContentPage))
    if not row: raise HTTPException(404, "Page not found")
    return absolutise(ContentPageOut.model_validate(row).model_dump(mode="json"), media_base(request))


def sniff(head: bytes) -> str | None:
    """Magic-byte detection. The client's Content-Type is attacker-controlled and is never read."""
    if head.startswith(b"\xff\xd8\xff"): return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"): return "image/png"
    if head.startswith(b"GIF8"): return "image/gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP": return "image/webp"
    if head[4:8] == b"ftyp" and head[8:12] in (b"avif", b"avis"): return "image/avif"
    return None


async def save_image_upload(file: UploadFile, subdir: str = "") -> tuple[str, str, int]:
    """Validates and stores an uploaded image; returns (url path, sniffed content type, bytes written).

    The client filename never reaches the path: the name is random and the extension is sniffed,
    so there is no string to sanitise and traversal is structurally impossible."""
    env = get_settings()
    head = await file.read(32); await file.seek(0); kind = sniff(head)
    if kind not in IMAGE_EXTENSIONS: raise HTTPException(415, "Only JPEG, PNG, WebP, AVIF or GIF images are accepted")
    root = Path(env.media_dir).resolve(); stamp = f"{subdir.strip('/')}/{now().strftime('%Y/%m')}".strip("/"); folder = root / stamp
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(16)}{IMAGE_EXTENSIONS[kind]}"; target = (folder / name).resolve()
    if not target.is_relative_to(root): raise HTTPException(400, "Invalid upload path")
    cap = env.max_upload_mb * 1024 * 1024; written = 0; staging = target.with_name(name + ".part")
    try:
        with staging.open("wb") as sink:
            while chunk := await file.read(65536):
                written += len(chunk)
                if written > cap: raise HTTPException(413, f"Images must be {env.max_upload_mb} MB or smaller")
                sink.write(chunk)
        if not written: raise HTTPException(400, "Empty upload")
        staging.replace(target)
    except BaseException:
        staging.unlink(missing_ok=True); raise
    return f"/media/{stamp}/{name}", kind, written


@content_router.post("/admin/media", response_model=MediaOut, status_code=201)
async def admin_upload_media(request: Request, db: Db, file: UploadFile = File(...), alt: str = Form(""),
                             width: int | None = Form(None), height: int | None = Form(None),
                             blurhash: str | None = Form(None), user: User = Depends(admin_user)):
    url, kind, written = await save_image_upload(file)
    asset = MediaAsset(url=url, filename=PurePosixPath(file.filename or url).name[:200],
                       content_type=kind, size_bytes=written, width=width, height=height,
                       blurhash=(blurhash or None), alt=alt[:200], uploaded_by=user.id)
    db.add(asset); db.commit(); db.refresh(asset)
    return MediaOut.model_validate(asset).model_copy(update={"url": abs_url(media_base(request), asset.url)})


@content_router.get("/admin/media", response_model=list[MediaOut])
def admin_list_media(db: Db, request: Request, response: Response, page: int = Query(1, ge=1), limit: int = Query(50, ge=1, le=200), _: User = Depends(admin_user)):
    # The body stays a plain list (the MCP tools iterate it); the total rides in a header for pagination.
    response.headers["X-Total-Count"] = str(db.scalar(select(func.count(MediaAsset.id))) or 0)
    rows = db.scalars(select(MediaAsset).order_by(MediaAsset.id.desc()).offset((page - 1) * limit).limit(limit)).all()
    base = media_base(request)
    return [MediaOut.model_validate(row).model_copy(update={"url": abs_url(base, row.url)}) for row in rows]


@content_router.delete("/admin/media/{asset_id}", status_code=204)
def admin_delete_media(asset_id: int, db: Db, _: User = Depends(admin_user)):
    asset = db.get(MediaAsset, asset_id)
    if not asset: raise HTTPException(404, "Media asset not found")
    root = Path(get_settings().media_dir).resolve()
    target = (root / asset.url.removeprefix("/media/")).resolve()
    if target.is_relative_to(root): target.unlink(missing_ok=True)
    db.delete(asset); db.commit()


def announce_offer(background: BackgroundTasks) -> None:
    """A newly live offer is announced to shoppers once (see app/notifications.py)."""
    from .notifications import announce_soon
    announce_soon(background)


def brand_in_use(db: Session, row: Brand) -> None:
    """A brand that still has products cannot be deleted: they would silently lose their brand."""
    count = db.scalar(select(func.count()).select_from(Product).where(Product.brand_id == row.id)) or 0
    if count:
        raise HTTPException(409, f"{count} product{'s' if count != 1 else ''} belong to this brand. Move them to another brand "
                                 "first, or hide the brand instead (set active to false).")


DELETE_GUARDS = {"brands": brand_in_use}


def content_crud(path: str, model: type, schema: type, out: type, label: str) -> None:
    """Registers list/create/update/delete/reorder for one content type.

    Nine types x five routes is 45 near-identical handlers; a factory keeps them from drifting.
    Admin list deliberately bypasses live() so scheduled and expired rows stay visible."""

    @content_router.get(f"/admin/{path}", response_model=list[out], name=f"admin_list_{path}")
    def _list(db: Db, _: User = Depends(admin_user)):
        return db.scalars(select(model).order_by(model.sort, model.id)).all()

    @content_router.post(f"/admin/{path}", response_model=out, status_code=201, name=f"admin_create_{path}")
    def _create(data: schema, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
        row = model(**data.model_dump()); db.add(row); bump_version(db)
        try: db.commit()
        except IntegrityError: db.rollback(); raise HTTPException(409, "Slug already exists")
        db.refresh(row)
        if path == "offers": announce_offer(background)
        return row

    @content_router.put(f"/admin/{path}/{{row_id}}", response_model=out, name=f"admin_update_{path}")
    def _update(row_id: int, data: schema, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
        row = db.get(model, row_id)
        if not row: raise HTTPException(404, f"{label} not found")
        for key, value in data.model_dump().items(): setattr(row, key, value)
        bump_version(db)
        try: db.commit()
        except IntegrityError: db.rollback(); raise HTTPException(409, "Slug already exists")
        db.refresh(row)
        if path == "offers": announce_offer(background)
        return row

    @content_router.delete(f"/admin/{path}/{{row_id}}", status_code=204, name=f"admin_delete_{path}")
    def _delete(row_id: int, db: Db, _: User = Depends(admin_user)):
        row = db.get(model, row_id)
        if not row: raise HTTPException(404, f"{label} not found")
        if guard := DELETE_GUARDS.get(path): guard(db, row)
        db.delete(row); bump_version(db); db.commit()

    @content_router.post(f"/admin/{path}/reorder", response_model=list[out], name=f"admin_reorder_{path}")
    def _reorder(data: ReorderIn, db: Db, _: User = Depends(admin_user)):
        rows = {row.id: row for row in db.scalars(select(model).where(model.id.in_(data.ids))).all()}
        for index, row_id in enumerate(data.ids):
            if row_id in rows: rows[row_id].sort = index
        bump_version(db); db.commit()
        return db.scalars(select(model).order_by(model.sort, model.id)).all()


for _spec in [("banners", Banner, BannerIn, BannerOut, "Banner"), ("offers", Offer, OfferIn, OfferOut, "Offer"),
              ("announcements", Announcement, AnnouncementIn, AnnouncementOut, "Announcement"),
              ("categories", Category, CategoryIn, CategoryOut, "Category"), ("brands", Brand, BrandIn, BrandOut, "Brand"),
              ("journal", JournalArticle, JournalArticleIn, JournalArticleOut, "Article"),
              ("stores", Store, StoreIn, StoreOut, "Store"), ("faq", FaqEntry, FaqIn, FaqOut, "FAQ entry"),
              ("pages", ContentPage, ContentPageIn, ContentPageOut, "Page")]:
    content_crud(*_spec)


@content_router.get("/admin/settings", response_model=list[SettingOut])
def admin_settings(db: Db, _: User = Depends(admin_user)):
    return db.scalars(select(AppSetting).order_by(AppSetting.group, AppSetting.key)).all()


@content_router.put("/admin/settings/{key}", response_model=SettingOut)
def admin_update_setting(key: str, data: SettingIn, db: Db, _: User = Depends(admin_user)):
    row = db.scalar(select(AppSetting).where(AppSetting.key == key))
    if row: row.value = data.value; row.group = data.group
    else: row = AppSetting(key=key, value=data.value, group=data.group); db.add(row)
    bump_version(db); db.commit(); db.refresh(row); return row


@content_router.get("/admin/products/{product_id}/images", response_model=list[ProductImageOut])
def admin_product_images(product_id: int, db: Db, _: User = Depends(admin_user)):
    return db.scalars(select(ProductImage).where(ProductImage.product_id == product_id).order_by(ProductImage.sort, ProductImage.id)).all()


@content_router.post("/admin/products/{product_id}/images", response_model=ProductImageOut, status_code=201)
def admin_add_product_image(product_id: int, data: ProductImageIn, db: Db, _: User = Depends(admin_user)):
    product = db.get(Product, product_id)
    if not product: raise HTTPException(404, "Product not found")
    image = ProductImage(product_id=product_id, **data.model_dump()); db.add(image)
    # Keep the card image in one field so the client never has to fall back to images[0].
    if not product.image_url: product.image_url = data.url; product.blurhash = data.blurhash
    bump_version(db); db.commit(); db.refresh(image); return image


@content_router.patch("/admin/product-images/{image_id}", response_model=ProductImageOut)
def admin_update_product_image(image_id: int, data: ProductImageAltIn, db: Db, _: User = Depends(admin_user)):
    image = db.get(ProductImage, image_id)
    if not image: raise HTTPException(404, "Product image not found")
    image.alt = (data.alt or "").strip()[:200] or None
    bump_version(db); db.commit(); db.refresh(image)
    return image


@content_router.delete("/admin/product-images/{image_id}", status_code=204)
def admin_delete_product_image(image_id: int, db: Db, _: User = Depends(admin_user)):
    image = db.get(ProductImage, image_id)
    if not image: raise HTTPException(404, "Product image not found")
    product = db.get(Product, image.product_id)
    db.delete(image); db.flush()
    if product and product.image_url == image.url:
        remaining = db.scalar(select(ProductImage).where(ProductImage.product_id == product.id).order_by(ProductImage.sort, ProductImage.id))
        product.image_url = remaining.url if remaining else None
        product.blurhash = remaining.blurhash if remaining else None
    bump_version(db); db.commit()


@content_router.post("/admin/products/{product_id}/images/reorder", response_model=list[ProductImageOut])
def admin_reorder_product_images(product_id: int, data: ReorderIn, db: Db, _: User = Depends(admin_user)):
    rows = {row.id: row for row in db.scalars(select(ProductImage).where(ProductImage.product_id == product_id)).all()}
    for index, image_id in enumerate(data.ids):
        if image_id in rows: rows[image_id].sort = index
    product = db.get(Product, product_id)
    if product and data.ids and data.ids[0] in rows:
        product.image_url = rows[data.ids[0]].url; product.blurhash = rows[data.ids[0]].blurhash
    bump_version(db); db.commit()
    return db.scalars(select(ProductImage).where(ProductImage.product_id == product_id).order_by(ProductImage.sort, ProductImage.id)).all()
