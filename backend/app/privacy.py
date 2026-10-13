"""Account deletion, required by the App Store (5.1.1(v)) and Google Play for any app with sign-up.

Two ways in, both ending in the same erasure:
- signed in, with the account's password (the app and the website's account pages);
- by a link emailed to the account's address (the website's /account/delete page, which Google Play lists as
  the place to ask for deletion without installing the app). This is also the only way for someone who signed
  up with Google, who has no password to give.

Deleting an account erases the person: their login, addresses, wishlist, bag, reviews, stock alerts,
contact messages and newsletter subscription. Orders and returns are kept, because they are financial
records a merchant must retain for tax and consumer law, but they are unlinked from the deleted user.
Analytics events and admin records are unlinked rather than deleted so aggregate numbers stay correct."""
import base64
import hashlib
import hmac
import json
import time
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .config import get_settings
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


class DeleteRequestIn(BaseModel):
    email: EmailStr


class DeleteConfirmIn(BaseModel):
    token: str = Field(min_length=20, max_length=600)


DELETE_LINK_MINUTES = 60
# One link per account every few minutes, so the form cannot be used to fill someone's inbox.
DELETE_LINK_EVERY_SECONDS = 300
delete_links_sent: dict[int, float] = {}


def delete_token(user: User, expires: int) -> str:
    """A link's proof: this account, until this moment. Signed with the server's key and bound to the account's
    current credentials, so it stops working if the password changes and nobody can make one for another account."""
    body = base64.urlsafe_b64encode(json.dumps({"sub": user.id, "exp": expires, "use": "delete-account"}, separators=(",", ":")).encode()).decode().rstrip("=")
    signature = hmac.new(get_settings().secret_key.encode(), f"{body}.{user.password_hash}".encode(), hashlib.sha256).hexdigest()
    return f"{body}.{signature}"


def user_for_delete_token(db: Session, token: str) -> User:
    problem = HTTPException(400, "This link is not valid or has expired. Ask for a new one.")
    try:
        body, signature = token.split(".")
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if payload.get("use") != "delete-account" or int(payload["exp"]) < time.time(): raise ValueError
        user = db.get(User, int(payload["sub"]))
    except (ValueError, KeyError, TypeError): raise problem from None
    if user is None or not hmac.compare_digest(token, delete_token(user, int(payload["exp"]))): raise problem
    return user


def refuse_if_staff(db: Session, user: User) -> StaffMember | None:
    if user.is_admin: raise HTTPException(409, "Administrator accounts must be removed by another administrator")
    member = db.get(StaffMember, user.id)
    if member and member.active:
        raise HTTPException(409, "Ask the store owner to deactivate your staff access before deleting this account")
    return member


@privacy_router.post("/auth/delete-request", status_code=202)
def request_account_deletion(data: DeleteRequestIn, background: BackgroundTasks, db: Db):
    """Emails a deletion link to the account's own address. The answer is the same whether or not the address has
    an account, so the form cannot be used to find out who shops here."""
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if user and not user.is_admin and time.monotonic() - delete_links_sent.get(user.id, -DELETE_LINK_EVERY_SECONDS) >= DELETE_LINK_EVERY_SECONDS:
        delete_links_sent[user.id] = time.monotonic()
        token = delete_token(user, int(time.time()) + DELETE_LINK_MINUTES * 60)
        link = f"{get_settings().public_url.rstrip('/')}/account/delete?token={token}"
        background.add_task(send_email, user.email, *emails.account_delete_link(user.name, link, DELETE_LINK_MINUTES))
    return {"message": f"If that address has an account, we have emailed it a link. The link works for {DELETE_LINK_MINUTES} minutes."}


@privacy_router.post("/auth/delete-confirm", status_code=204)
def confirm_account_deletion(data: DeleteConfirmIn, background: BackgroundTasks, db: Db):
    """The link from the email, confirmed on the website: the account is erased."""
    user = user_for_delete_token(db, data.token)
    user_id = user.id
    erase(db, user, refuse_if_staff(db, user), background)
    delete_links_sent.pop(user_id, None)


@privacy_router.delete("/auth/me", status_code=204)
def delete_account(data: DeleteAccountIn, background: BackgroundTasks, db: Db, user: User = Depends(current_user)):
    if not verify_password(data.password, user.password_hash): raise HTTPException(403, "Password is incorrect")
    erase(db, user, refuse_if_staff(db, user), background)


def erase(db: Session, user: User, member: StaffMember | None, background: BackgroundTasks) -> None:
    """Erases the person (see the top of this file for what goes and what is kept)."""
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
