import hashlib
import html
import smtplib
from email.message import EmailMessage

import httpx
import stripe
from fastapi import HTTPException

from .config import get_settings
from .money import to_amount


def send_email(to: str, subject: str, body: str, html: str | None = None) -> None:
    """Sends a plain-text email, with an HTML alternative when `html` is given (see app/emails.py)."""
    settings = get_settings()
    if not settings.smtp_host:
        if settings.environment == "production":
            raise RuntimeError("SMTP is not configured")
        # Development without SMTP: print the plain-text email so reset and restore links can be used.
        import logging
        logging.getLogger("uvicorn.error").info("EMAIL (not sent, no SMTP) to %s | %s\n%s", to, subject, body)
        return
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.smtp_from, to, subject
    message.set_content(body)
    if html: message.add_alternative(html, subtype="html")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


def refund_payment(intent_id: str, amount_cents: int, reference: str) -> str:
    """Refunds part or all of a Stripe PaymentIntent and returns the refund id."""
    settings = get_settings()
    if not settings.stripe_secret_key:
        raise HTTPException(503, "Stripe is not configured")
    stripe.api_key = settings.stripe_secret_key
    refund = stripe.Refund.create(payment_intent=intent_id, amount=amount_cents,
                                  idempotency_key=f"kali-refund-{reference}")
    return refund.id


def create_payment_intent(amount_cents: int, cart_key: str, email: str) -> dict:
    settings = get_settings()
    if not settings.stripe_secret_key:
        raise HTTPException(503, "Stripe is not configured")
    stripe.api_key = settings.stripe_secret_key
    intent = stripe.PaymentIntent.create(
        amount=amount_cents, currency="usd", receipt_email=email,
        automatic_payment_methods={"enabled": True}, metadata={"cart_key": cart_key},
        idempotency_key=f"kali-cart-{hashlib.sha256(f'{cart_key}:{amount_cents}'.encode()).hexdigest()}",
    )
    return {"payment_intent_id": intent.id, "client_secret": intent.client_secret, "amount": to_amount(amount_cents), "currency": "usd"}


def verify_payment(intent_id: str, expected_cents: int) -> None:
    settings = get_settings()
    if not settings.stripe_secret_key:
        raise HTTPException(503, "Stripe is not configured")
    stripe.api_key = settings.stripe_secret_key
    intent = stripe.PaymentIntent.retrieve(intent_id)
    if intent.status != "succeeded" or intent.amount_received != expected_cents:
        raise HTTPException(402, "Payment has not completed or the amount is invalid")


def easypost_request(method: str, path: str, data: dict | None = None) -> dict:
    key = get_settings().easypost_api_key
    if not key:
        raise HTTPException(503, "EasyPost is not configured")
    response = httpx.request(method, f"https://api.easypost.com/v2{path}", auth=(key, ""), json=data, timeout=20)
    if response.is_error:
        raise HTTPException(502, f"Shipping provider error: {response.text[:300]}")
    return response.json()
