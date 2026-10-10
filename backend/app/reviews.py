"""Customer reviews with photos, skin-profile filters, helpful votes and moderation.

Reviews are written by signed-in customers, start as `pending`, and go public only when an admin
approves them. The product's `rating` and `review_count` are always recomputed from approved
reviews, so the numbers a shopper sees are real."""
import math
import re
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import emails
from .config import get_settings
from .content import abs_url, media_base, save_image_upload
from .database import get_db
from .models import Order, OrderItem, Product, Review, ReviewPhoto, ReviewVote, User, now
from .schemas import SKIN_TONES, AdminReviewOut, AdminReviewUpdate, ReviewIn, ReviewOut, ReviewPage, ReviewSummary
from .security import admin_user, current_user, optional_user
from .services import send_email

reviews_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
PHOTO_PATH = re.compile(r"^/media/reviews/\d{4}/\d{2}/[0-9a-f]{32}\.(?:jpg|png|webp|avif|gif)$")
SORTS = {
    "recent": (Review.created_at.desc(),),
    "helpful": (Review.helpful_count.desc(), Review.created_at.desc()),
    "highest": (Review.rating.desc(), Review.created_at.desc()),
    "lowest": (Review.rating.asc(), Review.created_at.desc()),
}


def product_by_slug(db: Session, slug: str) -> Product:
    product = db.scalar(select(Product).where(Product.slug == slug, Product.active.is_(True)))
    if not product: raise HTTPException(404, "Product not found")
    return product


def shade_name(product: Product, shade_hex: str | None) -> str | None:
    if not shade_hex: return None
    return next((v.name for v in product.variants if (v.shade_hex or "").lower() == shade_hex.lower()), None)


def review_out(review: Review, base: str, product: Product | None = None) -> ReviewOut:
    return ReviewOut(id=review.id, author_name=review.author_name, rating=review.rating, title=review.title, body=review.body,
                     shade_hex=review.shade_hex, shade_name=shade_name(product or review.product, review.shade_hex),
                     skin_tone=review.skin_tone, skin_type=review.skin_type, verified_purchase=review.verified_purchase,
                     helpful_count=review.helpful_count, reply=review.reply, created_at=review.created_at,
                     photos=[abs_url(base, photo.url) for photo in review.photos])


def display_name(user: User) -> str:
    """First name and last initial: "Maya S." Enough to feel human without publishing a full name."""
    parts = user.name.split()
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0]}."


def has_purchased(db: Session, user: User, product_id: int) -> bool:
    return db.scalar(select(OrderItem.id).join(Order, Order.id == OrderItem.order_id)
                     .where(OrderItem.product_id == product_id, Order.user_id == user.id, Order.status.not_in(("cancelled", "refunded"))).limit(1)) is not None


def recompute_rating(db: Session, product_id: int) -> None:
    average, count = db.execute(select(func.avg(Review.rating), func.count(Review.id))
                                .where(Review.product_id == product_id, Review.status == "approved")).one()
    product = db.get(Product, product_id)
    product.rating = round(float(average or 0), 1); product.review_count = int(count or 0)


def summary(db: Session, product_id: int) -> ReviewSummary:
    approved = (Review.product_id == product_id, Review.status == "approved")
    distribution = {str(star): 0 for star in range(5, 0, -1)}
    for rating, count in db.execute(select(Review.rating, func.count()).where(*approved).group_by(Review.rating)).all():
        distribution[str(rating)] = count
    tones = {tone: 0 for tone in SKIN_TONES}
    for tone, count in db.execute(select(Review.skin_tone, func.count()).where(*approved, Review.skin_tone.is_not(None)).group_by(Review.skin_tone)).all():
        tones[tone] = count
    with_photos = db.scalar(select(func.count(func.distinct(ReviewPhoto.review_id))).join(Review, Review.id == ReviewPhoto.review_id).where(*approved)) or 0
    total = sum(distribution.values())
    average = sum(int(star) * n for star, n in distribution.items()) / total if total else 0
    return ReviewSummary(average=round(average, 2), count=total, distribution=distribution, with_photos=with_photos, skin_tones=tones)


@reviews_router.get("/products/{slug}/reviews", response_model=ReviewPage)
def list_reviews(slug: str, request: Request, db: Db, page: int = Query(1, ge=1), limit: int = Query(10, ge=1, le=50),
                 sort: str = Query("recent", pattern="^(recent|helpful|highest|lowest)$"), rating: int | None = Query(None, ge=1, le=5),
                 skin_tone: str | None = Query(None, pattern="^(fair|light|medium|tan|deep|rich)$"), with_photos: bool = False,
                 user: User | None = Depends(optional_user)):
    product = product_by_slug(db, slug)
    stmt = select(Review).where(Review.product_id == product.id, Review.status == "approved")
    if rating: stmt = stmt.where(Review.rating == rating)
    if skin_tone: stmt = stmt.where(Review.skin_tone == skin_tone)
    if with_photos: stmt = stmt.where(Review.id.in_(select(ReviewPhoto.review_id)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(*SORTS[sort]).offset((page - 1) * limit).limit(limit)).all()
    base = media_base(request)
    can_review, reason = False, "Sign in to write a review."
    if user:
        mine = db.scalar(select(Review).where(Review.product_id == product.id, Review.user_id == user.id))
        if mine: reason = "Thanks, you have already reviewed this." if mine.status == "approved" else "Your review is waiting for approval."
        else: can_review, reason = True, None
    return ReviewPage(items=[review_out(row, base, product) for row in rows], page=page, pages=math.ceil(total / limit) if total else 0,
                      total=total, summary=summary(db, product.id), can_review=can_review, review_block_reason=reason)


def photo_path(url: str) -> str:
    """Accepts a URL returned by /reviews/photos (absolute or relative) and returns its stored path."""
    path = url[url.index("/media/reviews/"):] if "/media/reviews/" in url else url
    if not PHOTO_PATH.match(path): raise HTTPException(422, "Photos must be uploaded through /reviews/photos first")
    root = Path(get_settings().media_dir).resolve()
    if not (root / path.removeprefix("/media/")).resolve().is_file(): raise HTTPException(422, "Uploaded photo not found")
    return path


@reviews_router.post("/reviews/photos", status_code=201)
async def upload_review_photo(request: Request, file: UploadFile = File(...), _: User = Depends(current_user)):
    url, _kind, _size = await save_image_upload(file, "reviews")
    return {"url": abs_url(media_base(request), url)}


@reviews_router.post("/products/{slug}/reviews", response_model=ReviewOut, status_code=201)
def create_review(slug: str, data: ReviewIn, request: Request, background: BackgroundTasks, db: Db, user: User = Depends(current_user)):
    product = product_by_slug(db, slug)
    if data.shade_hex and data.shade_hex.lower() not in {(v.shade_hex or "").lower() for v in product.variants if v.shade_hex}:
        raise HTTPException(422, "That shade does not belong to this product")
    review = Review(product_id=product.id, user_id=user.id, author_name=display_name(user), rating=data.rating, title=data.title.strip(),
                    body=data.body.strip(), shade_hex=data.shade_hex, skin_tone=data.skin_tone, skin_type=data.skin_type,
                    verified_purchase=has_purchased(db, user, product.id), status="pending",
                    photos=[ReviewPhoto(url=photo_path(url), sort=index) for index, url in enumerate(data.photo_urls)])
    db.add(review)
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "You have already reviewed this product")
    db.refresh(review)
    background.add_task(send_email, user.email, *emails.review_received(review))
    return review_out(review, media_base(request), product)


@reviews_router.post("/reviews/{review_id}/helpful")
def mark_helpful(review_id: int, db: Db, user: User | None = Depends(optional_user),
                 x_anonymous_id: str | None = Header(default=None, alias="X-Anonymous-ID")):
    review = db.get(Review, review_id)
    if not review or review.status != "approved": raise HTTPException(404, "Review not found")
    voter = f"user:{user.id}" if user else (f"anon:{x_anonymous_id}" if x_anonymous_id and 8 <= len(x_anonymous_id) <= 64 else None)
    if not voter: raise HTTPException(422, "Sign in or send X-Anonymous-ID to vote")
    if user and user.id == review.user_id: raise HTTPException(409, "You cannot vote on your own review")
    db.add(ReviewVote(review_id=review.id, voter_key=voter))
    try:
        db.flush(); review.helpful_count += 1; db.commit()
        return {"helpful_count": review.helpful_count, "voted": True}
    except IntegrityError:
        db.rollback(); db.refresh(review)
        return {"helpful_count": review.helpful_count, "voted": False}


# --- admin --------------------------------------------------------------------------------------------

def admin_out(review: Review, base: str) -> AdminReviewOut:
    return AdminReviewOut(**review_out(review, base).model_dump(), status=review.status, product_id=review.product_id,
                          product_name=review.product.name, user_id=review.user_id)


@reviews_router.get("/admin/reviews", response_model=list[AdminReviewOut])
def admin_reviews(request: Request, response: Response, db: Db, status: str | None = Query(None, pattern="^(pending|approved|rejected)$"),
                  limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0), _: User = Depends(admin_user)):
    count = select(func.count(Review.id))
    if status: count = count.where(Review.status == status)
    response.headers["X-Total-Count"] = str(db.scalar(count) or 0)
    stmt = select(Review).order_by(Review.created_at.desc(), Review.id.desc()).offset(offset).limit(limit)
    if status: stmt = stmt.where(Review.status == status)
    base = media_base(request)
    return [admin_out(row, base) for row in db.scalars(stmt).all()]


@reviews_router.get("/admin/reviews/counts")
def admin_review_counts(db: Db, _: User = Depends(admin_user)):
    counts = dict(db.execute(select(Review.status, func.count(Review.id)).group_by(Review.status)).all())
    return {status: counts.get(status, 0) for status in ("pending", "approved", "rejected")}


@reviews_router.patch("/admin/reviews/{review_id}", response_model=AdminReviewOut)
def admin_moderate(review_id: int, data: AdminReviewUpdate, request: Request, db: Db, _: User = Depends(admin_user)):
    review = db.get(Review, review_id)
    if not review: raise HTTPException(404, "Review not found")
    review.status = data.status; review.moderated_at = now()
    if data.reply is not None: review.reply = data.reply.strip() or None
    if data.status == "approved":
        from .loyalty import award
        award(db, review.user_id, "review_photo" if review.photos else "review", reason=f"review:{review.id}",
              note=f"Review of {review.product.name}" if review.product else None)
    db.flush(); recompute_rating(db, review.product_id); db.commit(); db.refresh(review)
    return admin_out(review, media_base(request))


@reviews_router.delete("/admin/reviews/{review_id}", status_code=204)
def admin_delete_review(review_id: int, db: Db, _: User = Depends(admin_user)):
    review = db.get(Review, review_id)
    if not review: raise HTTPException(404, "Review not found")
    product_id = review.product_id
    db.execute(ReviewVote.__table__.delete().where(ReviewVote.review_id == review_id))
    db.delete(review); db.flush(); recompute_rating(db, product_id); db.commit()
