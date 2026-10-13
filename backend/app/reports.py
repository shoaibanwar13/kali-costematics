"""Reporting something objectionable: a customer's review, an answer from the AI advisor, an AI try-on picture.

Google Play requires an in-app way to report user-written and AI-generated content. A report lands in the
store's inbox (Admin > Inbox) as a message, with enough about the thing reported for staff to find it and act:
hide a review under Admin > Reviews, or look into what the AI said. Nothing is hidden automatically, so a
report cannot be used to take a competitor's good review down.
"""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import AiTryOn, ContactMessage, Product, Review, User
from .security import optional_user

reports_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

REASONS = {"offensive": "Offensive or hateful", "spam": "Spam or advertising", "false": "False or misleading",
           "personal": "Shares personal information", "unsafe": "Unsafe or harmful advice", "other": "Something else"}
SUBJECTS = {"review": "Reported review", "advisor": "Reported AI advisor answer", "ai_tryon": "Reported AI try-on picture"}
# Reports from someone who is not signed in have no address to reply to.
NO_REPLY = "no-reply@kalicosmetic.com"


class ReportIn(BaseModel):
    kind: Literal["review", "advisor", "ai_tryon"]
    # The review's id, the AI try-on's own id (the one the app holds), or nothing for an advisor answer (its
    # text travels in `quoted`).
    ref: str = Field(default="", max_length=120)
    reason: Literal["offensive", "spam", "false", "personal", "unsafe", "other"]
    details: str = Field(default="", max_length=1000)
    # What the AI said, as the shopper saw it, so staff can read it without the conversation.
    quoted: str = Field(default="", max_length=2000)


def describe(db: Session, data: ReportIn) -> tuple[str, str]:
    """A short tag that names the thing (also used to spot a repeat), and the lines that describe it to staff."""
    if data.kind == "review":
        review = db.get(Review, int(data.ref)) if data.ref.isdigit() else None
        if review is None or review.status != "approved": raise HTTPException(404, "Review not found")
        product = db.get(Product, review.product_id)
        return (f"Review #{review.id}",
                f"Product: {product.name if product else review.product_id}\nBy: {review.author_name} ({review.rating} stars)\n"
                f"Title: {review.title}\n\n{review.body[:1500]}")
    if data.kind == "ai_tryon":
        tryon = db.scalar(select(AiTryOn).where(AiTryOn.token == data.ref)) if data.ref else None
        product = db.get(Product, tryon.product_id) if tryon else None
        # Named by its row number, never by its id: the id is what opens the picture.
        picture = f"\nPicture: {tryon.result_url}" if tryon and tryon.result_url else "" if tryon else "\nThe picture has already been deleted."
        return (f"AI try-on #{tryon.id}" if tryon else "AI try-on", f"Product: {product.name if product else 'unknown'}{picture}")
    if not data.quoted.strip(): raise HTTPException(422, "Include the answer you are reporting")
    return "AI advisor answer", f"The advisor said:\n{data.quoted.strip()}"


@reports_router.post("/reports", status_code=201)
def report(data: ReportIn, db: Db, user: User | None = Depends(optional_user)):
    tag, about = describe(db, data)
    name, email = (user.name, user.email.lower()) if user else ("A shopper (not signed in)", NO_REPLY)
    opening = f"{tag}\nReason: {REASONS[data.reason]}"
    thanks = {"message": "Thank you. Our team will review it."}
    # The same person reporting the same review again while the first report is still open adds nothing.
    if user and data.kind != "advisor":
        repeat = db.scalar(select(ContactMessage.id).where(ContactMessage.email == email, ContactMessage.subject == SUBJECTS[data.kind],
                                                           ContactMessage.status == "new", ContactMessage.message.startswith(f"{tag}\n")))
        if repeat: return thanks
    note = f"\nReporter's note: {data.details.strip()}" if data.details.strip() else ""
    db.add(ContactMessage(name=name[:120], email=email, subject=SUBJECTS[data.kind], message=f"{opening}{note}\n\n{about}"))
    db.commit()
    return thanks
