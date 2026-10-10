"""AI try-on for bags and jewellery, through Leonardo AI.

Makeup is tried on live, on the shopper's own device (the virtual try-on in the clients); nothing of that touches
this module. A bag or a necklace cannot be drawn on a face mesh, so for products with a `wear_type` the shopper
sends one photo of themselves instead, and Leonardo's FLUX.1 Kontext model (which edits a picture using other
pictures as references) returns that photo with the product worn:

    photo + product photo -> upload both to Leonardo -> one generation with both as context images -> result

What matters here:
* Consent and privacy. The photo leaves the store for a third party, so the request must carry the shopper's
  explicit consent. The photo is held in memory for the length of the job and never written to disk; only the
  result is stored, under an unguessable token, and the cleanup job deletes it after `keep_days`.
* Cost. Every image spends Leonardo API credits, so try-ons are limited per shopper per day (and to signed-in
  shoppers by default). Failed jobs do not count.
* It is slow (10-40 s), so POST returns at once with a token and the client polls GET until it is done.

Everything tunable (limits, the model, the prompt per wear type) is the `ai_tryon` setting; the API key is
LEONARDO_API_KEY. Without the key the feature is off and the clients hide it.
"""
import json
import logging
import math
import secrets
import time
from datetime import timedelta
from io import BytesIO
from pathlib import Path
from typing import Annotated

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, HTTPException, Request, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import defaults
from .catalog import WEAR_TYPES
from .config import get_settings
from .content import media_base, setting
from .database import SessionLocal, get_db
from .models import AiTryOn, Product, ProductVariant, User, now
from .security import admin_user, optional_user

ai_tryon_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
log = logging.getLogger("kali.ai_tryon")

MAX_UPLOAD_BYTES = 12 * 1024 * 1024
MAX_SIDE = 1568
# The sizes FLUX.1 Kontext accepts on Leonardo, per side.
SIDES = (672, 720, 752, 832, 880, 944, 1024, 1104, 1184, 1248, 1392, 1456, 1568)
MAX_PIXELS = 1_320_000
POLL_SECONDS = 3.0
POLL_TIMEOUT = 150.0
FAILED = "We couldn't create your try-on this time. Please try again in a moment."


def cfg(db: Session) -> dict:
    return setting(db, "ai_tryon", defaults.AI_TRYON)


def available(db: Session) -> bool:
    """On when the store has a Leonardo key and the merchant has not switched the feature off."""
    return bool(get_settings().leonardo_api_key.strip()) and bool(cfg(db).get("enabled", True))


# --- images ------------------------------------------------------------------------------------------------

def prepare(data: bytes) -> tuple[bytes, int, int]:
    """Any uploaded picture as an upright RGB JPEG no larger than MAX_SIDE, with its size. Phone photos carry
    their rotation in EXIF, which image models ignore, so it is applied here. Raises ValueError if it is not an image."""
    try:
        image = Image.open(BytesIO(data))
        image = ImageOps.exif_transpose(image)
        if image.mode in ("RGBA", "LA", "P"):
            # Product cut-outs on transparency go onto white, as they look on the site.
            rgba = image.convert("RGBA")
            ground = Image.new("RGB", rgba.size, (255, 255, 255))
            ground.paste(rgba, mask=rgba.split()[-1])
            image = ground
        else:
            image = image.convert("RGB")
        image.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
        out = BytesIO()
        image.save(out, format="JPEG", quality=90)
        return out.getvalue(), image.width, image.height
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise ValueError("not an image") from error


def output_size(width: int, height: int) -> tuple[int, int]:
    """The allowed output size for the photo's shape (so the result is not cropped or stretched): among the sizes
    within about 2% of that shape, the largest."""
    shape = math.log(width / height)
    options = [(w, h) for w in SIDES for h in SIDES if w * h <= MAX_PIXELS]
    return min(options, key=lambda size: (int(abs(math.log(size[0] / size[1]) - shape) / 0.02), -size[0] * size[1]))


def product_photo(product: Product, variant: ProductVariant | None) -> bytes:
    """The picture of the product to wear: the chosen variant's own photo, else the product's."""
    source = (variant.image_url if variant and variant.image_url else None) or product.image_url or (product.images[0].url if product.images else None)
    if not source: raise ValueError("no product photo")
    if source.startswith("/media/"):
        root = Path(get_settings().media_dir).resolve()
        path = (root / source.removeprefix("/media/")).resolve()
        if not path.is_relative_to(root) or not path.is_file(): raise ValueError("product photo missing")
        return path.read_bytes()
    if source.startswith(("http://", "https://")):
        response = httpx.get(source, timeout=30, follow_redirects=True)
        response.raise_for_status()
        return response.content
    raise ValueError("unsupported product photo")


def prompt_for(db: Session, product: Product) -> str:
    settings = cfg(db)
    prompts = {**defaults.AI_TRYON["prompts"], **(settings.get("prompts") or {})}
    item = WEAR_TYPES.get(product.wear_type or "", "item").split(" (")[0].split(" or ")[0].lower()
    suffix = str(settings.get("prompt_suffix") or defaults.AI_TRYON["prompt_suffix"]).replace("{item}", item)
    return f"{prompts.get(product.wear_type or '', prompts['necklace'])} {suffix}".replace("{item}", item)


# --- Leonardo ----------------------------------------------------------------------------------------------

class LeonardoError(Exception):
    pass


class Leonardo:
    """The four calls a try-on needs. Docs: https://docs.leonardo.ai (init-image, generations)."""

    def __init__(self, key: str, base: str, client: httpx.Client | None = None):
        self.base = base.rstrip("/")
        self.http = client or httpx.Client(timeout=60)
        self.headers = {"accept": "application/json", "authorization": f"Bearer {key}", "content-type": "application/json"}

    def _json(self, method: str, path: str, body: dict | None = None) -> dict:
        try:
            response = self.http.request(method, f"{self.base}{path}", headers=self.headers, json=body)
        except httpx.HTTPError as error:
            raise LeonardoError(f"Leonardo unreachable: {error}") from error
        if response.status_code >= 400: raise LeonardoError(f"Leonardo {method} {path} -> {response.status_code}: {response.text[:300]}")
        return response.json()

    def upload(self, jpeg: bytes) -> str:
        """Uploads a JPEG as an init image (a presigned S3 form, valid for two minutes) and returns its id."""
        slot = self._json("POST", "/init-image", {"extension": "jpg"})["uploadInitImage"]
        fields = json.loads(slot["fields"]) if isinstance(slot["fields"], str) else slot["fields"]
        try:
            # Presigned fields first, then the file, as S3 requires. No auth header: the signature is in the fields.
            sent = self.http.post(slot["url"], data=fields, files={"file": ("photo.jpg", jpeg, "image/jpeg")})
        except httpx.HTTPError as error:
            raise LeonardoError(f"upload failed: {error}") from error
        if sent.status_code >= 300: raise LeonardoError(f"upload -> {sent.status_code}: {sent.text[:200]}")
        return slot["id"]

    def generate(self, prompt: str, image_ids: list[str], width: int, height: int, model_id: str) -> tuple[str, int]:
        job = self._json("POST", "/generations", {
            "modelId": model_id, "prompt": prompt, "num_images": 1, "width": width, "height": height,
            "contextImages": [{"type": "UPLOADED", "id": image_id} for image_id in image_ids], "enhancePrompt": False,
        })["sdGenerationJob"]
        return job["generationId"], int(job.get("apiCreditCost") or 0)

    def result(self, generation_id: str) -> tuple[str, str | None]:
        """(status, image url): status is PENDING, COMPLETE or FAILED."""
        data = self._json("GET", f"/generations/{generation_id}").get("generations_by_pk") or {}
        images = data.get("generated_images") or []
        return str(data.get("status") or "PENDING"), (images[0].get("url") if images else None)

    def download(self, url: str) -> bytes:
        try:
            response = self.http.get(url, follow_redirects=True)
        except httpx.HTTPError as error:
            raise LeonardoError(f"download failed: {error}") from error
        if response.status_code >= 400: raise LeonardoError(f"download -> {response.status_code}")
        return response.content


def leonardo() -> Leonardo:
    """The client for this store's key (tests replace this)."""
    env = get_settings()
    return Leonardo(env.leonardo_api_key.strip(), env.leonardo_api_url)


# --- the job -----------------------------------------------------------------------------------------------

def result_path(token: str) -> Path:
    folder = Path(get_settings().media_dir).resolve() / "tryon"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{token}.jpg"


def run(token: str, photo: bytes, width: int, height: int) -> None:
    """Runs one try-on to the end. `photo` is the shopper's prepared JPEG; it lives only in this call."""
    with SessionLocal() as db:
        row = db.scalar(select(AiTryOn).where(AiTryOn.token == token))
        if row is None or row.status == "deleted": return
        row.status = "running"; db.commit()
        try:
            product = db.get(Product, row.product_id)
            variant = db.get(ProductVariant, row.variant_id) if row.variant_id else None
            item, _, _ = prepare(product_photo(product, variant))
            client = leonardo()
            # The shopper first, the product second: the prompts refer to them in that order.
            ids = [client.upload(photo), client.upload(item)]
            out_width, out_height = output_size(width, height)
            model = str(cfg(db).get("model_id") or defaults.AI_TRYON["model_id"])
            generation, credits = client.generate(prompt_for(db, product), ids, out_width, out_height, model)
            row.provider_id = generation; row.credits = credits; db.commit()
            deadline = time.monotonic() + POLL_TIMEOUT
            while True:
                status, url = client.result(generation)
                if status == "COMPLETE" and url: break
                if status == "FAILED": raise LeonardoError("generation failed")
                if time.monotonic() > deadline: raise LeonardoError("generation timed out")
                time.sleep(POLL_SECONDS)
            image, _, _ = prepare(client.download(url))
            # Deleted by the shopper while it was being made: it stays deleted, and no picture is written.
            db.refresh(row)
            if row.status == "deleted":
                row.finished_at = now(); db.commit()
                return
            result_path(token).write_bytes(image)
            row.result_url = f"/media/tryon/{token}.jpg"; row.status = "done"
        except Exception as error:  # noqa: BLE001 -- whatever went wrong, the shopper gets a clean failure
            log.exception("AI try-on %s failed", token)
            row.status = "failed"
            # A refusal (moderation) reads differently from an outage.
            refused = "moderat" in str(error).lower() or "nsfw" in str(error).lower()
            row.error = "This photo could not be used. Please try a different, well-lit photo." if refused else FAILED
        row.finished_at = now()
        db.commit()


def cleanup(db: Session) -> dict:
    """Deletes results (file and record) older than `keep_days`, and jobs stuck unfinished for an hour."""
    keep = max(1, int(cfg(db).get("keep_days", 7) or 7))
    old = db.scalars(select(AiTryOn).where(AiTryOn.created_at < now() - timedelta(days=keep))).all()
    for row in old:
        result_path(row.token).unlink(missing_ok=True)
        db.delete(row)
    stuck = db.scalars(select(AiTryOn).where(AiTryOn.status.in_(("queued", "running")), AiTryOn.created_at < now() - timedelta(hours=1))).all()
    for row in stuck: row.status = "failed"; row.error = FAILED; row.finished_at = now()
    db.commit()
    return {"deleted": len(old), "unstuck": len(stuck)}


# --- limits ------------------------------------------------------------------------------------------------

def used_today(db: Session, user: User | None, visitor: str | None) -> int:
    """Try-ons started in the last 24 hours that were not failures."""
    who = AiTryOn.user_id == user.id if user else AiTryOn.visitor == visitor
    if not user and not visitor: return 0
    return int(db.scalar(select(func.count()).select_from(AiTryOn).where(who, AiTryOn.status != "failed", AiTryOn.created_at >= now() - timedelta(hours=24))) or 0)


def allowance(db: Session, user: User | None) -> int:
    settings = cfg(db)
    if user: return max(0, int(settings.get("daily_limit", 5) or 0))
    if settings.get("require_login", True): return 0
    return max(0, int(settings.get("guest_daily_limit", 2) or 0))


def out(row: AiTryOn, base: str, product: Product | None = None) -> dict:
    return {"id": row.token, "status": row.status, "error": row.error, "created_at": row.created_at,
            "image_url": f"{base}{row.result_url}" if row.result_url and row.status == "done" else None,
            "product": {"id": product.id, "slug": product.slug, "name": product.name} if product else None}


# --- endpoints ---------------------------------------------------------------------------------------------

@ai_tryon_router.get("/tryon/ai")
def ai_tryon_info(db: Db, user: User | None = Depends(optional_user), x_anonymous_id: str | None = Header(default=None, max_length=100)):
    """What the clients need before offering it: is it on, who may use it, how many are left today, photo tips."""
    settings = cfg(db)
    limit = allowance(db, user)
    return {"enabled": available(db), "require_login": bool(settings.get("require_login", True)), "signed_in": user is not None,
            "daily_limit": limit, "remaining": max(0, limit - used_today(db, user, x_anonymous_id)),
            "keep_days": max(1, int(settings.get("keep_days", 7) or 7)), "wear_types": list(WEAR_TYPES),
            "tips": {**defaults.AI_TRYON["tips"], **(settings.get("tips") or {})}}


@ai_tryon_router.post("/tryon/ai", status_code=202)
def start_ai_tryon(request: Request, background: BackgroundTasks, db: Db, photo: UploadFile = File(...), product_id: int = Form(...),
                   variant_id: int | None = Form(default=None), consent: bool = Form(default=False),
                   user: User | None = Depends(optional_user), x_anonymous_id: str | None = Header(default=None, max_length=100)):
    """Starts a try-on of one bag or piece of jewellery on the shopper's photo. Poll GET /tryon/ai/{id}."""
    if not available(db): raise HTTPException(503, "The AI try-on is not available right now.")
    if not consent: raise HTTPException(422, "Please agree to your photo being sent for the try-on.")
    settings = cfg(db)
    if user is None and settings.get("require_login", True): raise HTTPException(401, "Sign in to use the AI try-on.")
    visitor = (x_anonymous_id or "").strip() or None
    if user is None and visitor is None: raise HTTPException(422, "Missing visitor id.")
    product = db.get(Product, product_id)
    if not product or not product.active or product.kind != "product": raise HTTPException(404, "Product not found")
    if product.wear_type not in WEAR_TYPES: raise HTTPException(422, "The AI try-on is for bags and jewellery. Use the live try-on for makeup.")
    variant = None
    if variant_id is not None:
        variant = next((v for v in product.live_variants if v.id == variant_id), None)
        if variant is None: raise HTTPException(422, "That option is not available for this product")
    try: product_photo(product, variant)
    except (ValueError, httpx.HTTPError): raise HTTPException(422, "This product has no photo to try on yet.")
    limit = allowance(db, user)
    if used_today(db, user, visitor) >= limit:
        raise HTTPException(429, f"You have used today's {limit} AI try-ons. They refresh tomorrow." if limit else "Sign in to use the AI try-on.")
    data = photo.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES: raise HTTPException(413, "That photo is larger than 12 MB. Please choose a smaller one.")
    try: jpeg, width, height = prepare(data)
    except ValueError: raise HTTPException(422, "We couldn't read that photo. Please use a JPEG or PNG.")
    if min(width, height) < 256: raise HTTPException(422, "That photo is too small. Please use a larger, clear photo.")
    row = AiTryOn(token=secrets.token_urlsafe(24), user_id=user.id if user else None, visitor=None if user else visitor,
                  product_id=product.id, variant_id=variant.id if variant else None, status="queued")
    db.add(row); db.commit(); db.refresh(row)
    background.add_task(run, row.token, jpeg, width, height)
    return {**out(row, media_base(request), product), "remaining": max(0, limit - used_today(db, user, visitor))}


def owned(db: Session, token: str) -> AiTryOn:
    row = db.scalar(select(AiTryOn).where(AiTryOn.token == token))
    if not row: raise HTTPException(404, "Try-on not found")
    return row


@ai_tryon_router.get("/tryon/ai/{token}")
def ai_tryon_status(token: str, request: Request, db: Db):
    """The state of a try-on. The token is the key: whoever holds it started the try-on."""
    row = owned(db, token)
    return out(row, media_base(request), db.get(Product, row.product_id))


@ai_tryon_router.delete("/tryon/ai/{token}", status_code=204)
def delete_ai_tryon(token: str, db: Db):
    """Removes a result now rather than waiting for the cleanup."""
    row = owned(db, token)
    result_path(row.token).unlink(missing_ok=True)
    # The record stays (it still counts toward today's limit: the credits were spent); the picture is gone.
    row.result_url = None; row.status = "deleted"
    db.commit()


@ai_tryon_router.get("/admin/ai-tryon")
def admin_ai_tryon(db: Db, _: User = Depends(admin_user)):
    """Usage and cost at a glance: how many try-ons ran, and the Leonardo credits they spent."""
    def window(days: int) -> dict:
        since = now() - timedelta(days=days)
        rows = db.execute(select(AiTryOn.status, func.count(), func.coalesce(func.sum(AiTryOn.credits), 0)).where(AiTryOn.created_at >= since)
                          .group_by(AiTryOn.status)).all()
        return {"total": sum(count for _, count, _ in rows), "credits": int(sum(credits for _, _, credits in rows)),
                "by_status": {status: count for status, count, _ in rows}}
    env = get_settings()
    return {"configured": bool(env.leonardo_api_key.strip()), "enabled": available(db), "today": window(1), "last_7_days": window(7),
            "products": int(db.scalar(select(func.count()).select_from(Product).where(Product.wear_type.is_not(None), Product.active.is_(True))) or 0)}
