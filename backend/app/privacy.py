"""Account deletion, required by the App Store (5.1.1(v)) and Google Play for any app with sign-up.

Deleting an account erases the person: their login, addresses, wishlist, bag, reviews, stock alerts,
contact messages and newsletter subscription. Orders and returns are kept, because they are financial
records a merchant must retain for tax and consumer law, but they are unlinked from the deleted user.
Analytics events and admin records are unlinked rather than deleted so aggregate numbers stay correct."""
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .database import get_db
from .models import (AdminAction, AnalyticsEvent, CartAdjustment, CartItem, ContactMessage, InventoryMovement, MediaAsset,
                     NewsletterSubscriber, Order, PasswordReset, ReturnRequest, Review, ReviewVote, SavedAddress,
                     StockAlert, User, WishlistItem, CartMeta, DeviceToken, PointsTransaction, Referral, RitualReminder,
                     NotificationRead, UserNotification, Membership, AiTryOn, SkinCheck,
                     WhatsAppContact, WhatsAppMessage, StaffBranch, StaffMember)
from .reviews import recompute_rating
from . import emails
from .security import current_user, verify_password
from .services import send_email

privacy_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]


class DeleteAccountIn(BaseModel):
    # Re-entering the password proves it is the account holder and not someone holding an unlocked phone.
    password: str = Field(min_length=1, max_length=128)


@privacy_router.delete("/auth/me", status_code=204)
def delete_account(data: DeleteAccountIn, background: BackgroundTasks, db: Db, user: User = Depends(current_user)):
    if not verify_password(data.password, user.password_hash): raise HTTPException(403, "Password is incorrect")
    if user.is_admin: raise HTTPException(409, "Administrator accounts must be removed by another administrator")
    member = db.get(StaffMember, user.id)
    if member and member.active:
        raise HTTPException(409, "Ask the store owner to deactivate your staff access before deleting this account")
    email, cart_key = user.email.lower(), f"user:{user.id}"
    # Built before the row is deleted; sent after the response, to the address that is about to be erased.
    goodbye = emails.account_deleted(user.name)

    reviews = db.scalars(select(Review).where(Review.user_id == user.id)).all()
    products = {review.product_id for review in reviews}
    if reviews:
        db.execute(delete(ReviewVote).where(ReviewVote.review_id.in_([review.id for review in reviews])))
        for review in reviews: db.delete(review)  # ORM delete so review photos cascade
    db.execute(delete(ReviewVote).where(ReviewVote.voter_key == cart_key))

    for model in (WishlistItem, SavedAddress, PasswordReset): db.execute(delete(model).where(model.user_id == user.id))
    db.execute(delete(StockAlert).where((StockAlert.user_id == user.id) | (func.lower(StockAlert.email) == email)))
    db.execute(delete(CartItem).where(CartItem.cart_key == cart_key))
    db.execute(delete(CartAdjustment).where(CartAdjustment.cart_key == cart_key))
    db.execute(delete(ContactMessage).where(func.lower(ContactMessage.email) == email))
    db.execute(delete(NewsletterSubscriber).where(func.lower(NewsletterSubscriber.email) == email))

    # Phase 4: loyalty ledger, referrals (either side), push devices, bag recovery state, Ritual reminders.
    for model in (PointsTransaction, DeviceToken, RitualReminder, Membership, SkinCheck): db.execute(delete(model).where(model.user_id == user.id))
    # Registered products become nobody's; the codes themselves stay valid.
    from .authenticity import forget as forget_products
    forget_products(db, user.id)
    # WhatsApp conversations tied to this account go too.
    for contact in db.scalars(select(WhatsAppContact).where(WhatsAppContact.user_id == user.id)).all():
        db.execute(delete(WhatsAppMessage).where(WhatsAppMessage.wa_id == contact.wa_id))
        db.delete(contact)
    # AI try-on pictures show the person: the files go with the records.
    from .ai_tryon import result_path
    for tryon in db.scalars(select(AiTryOn).where(AiTryOn.user_id == user.id)).all():
        result_path(tryon.token).unlink(missing_ok=True)
        db.delete(tryon)
    # Inbox: personal messages and read markers on broadcasts (the broadcasts themselves stay).
    for model in (NotificationRead, UserNotification): db.execute(delete(model).where(model.user_id == user.id))
    db.execute(delete(Referral).where((Referral.referrer_id == user.id) | (Referral.referee_id == user.id)))
    db.execute(delete(CartMeta).where((CartMeta.cart_key == cart_key) | (CartMeta.user_id == user.id)))
    db.execute(update(User).where(User.referred_by_id == user.id).values(referred_by_id=None))
    for model in (Order, ReturnRequest, AnalyticsEvent, AdminAction): db.execute(update(model).where(model.user_id == user.id).values(user_id=None))
    db.execute(update(InventoryMovement).where(InventoryMovement.actor_id == user.id).values(actor_id=None))
    if member:
        db.execute(delete(StaffBranch).where(StaffBranch.user_id == user.id))
        db.delete(member)
    db.execute(update(MediaAsset).where(MediaAsset.uploaded_by == user.id).values(uploaded_by=None))

    db.flush()
    for product_id in products: recompute_rating(db, product_id)
    db.delete(user); db.commit()
    background.add_task(send_email, email, *goodbye)


@privacy_router.get("/newsletter/unsubscribe", response_class=HTMLResponse, include_in_schema=False)
def newsletter_unsubscribe(db: Db, email: str = Query(max_length=255), token: str = Query(max_length=64)):
    """One-click unsubscribe from the link in marketing email. The token is an HMAC of the address, so a link
    only ever works for the inbox it was sent to."""
    import hmac as _hmac
    valid = _hmac.compare_digest(token, emails.unsubscribe_token(email))
    if valid:
        subscriber = db.scalar(select(NewsletterSubscriber).where(func.lower(NewsletterSubscriber.email) == email.strip().lower()))
        if subscriber and subscriber.active:
            subscriber.active = False
            db.commit()
    title = "You're unsubscribed." if valid else "This link isn't valid."
    line = ("You won't get any more Kali list emails. Order and account emails still reach you." if valid
            else "It may have been copied incompletely. Reply to any Kali email and we'll remove you by hand.")
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title></head><body style="margin:0;background:#f4efe9;font-family:Helvetica,Arial,sans-serif;color:#171214">
<div style="max-width:520px;margin:12vh auto;padding:40px 32px;background:#fbf9f6;text-align:center">
<p style="margin:0 0 10px;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#e53255">Kali Cosmetics</p>
<h1 style="margin:0 0 14px;font:400 32px/1.15 Georgia,serif">{title}</h1><p style="margin:0;line-height:1.6;color:#7a6f73">{line}</p>
</div></body></html>""", status_code=200 if valid else 400)
