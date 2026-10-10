"""WhatsApp: a chat button, an advisor that answers there, and order updates.

Three layers, each working without the next:

1. A "Chat on WhatsApp" link. It needs only the store's number (Settings > WhatsApp): the clients open
   wa.me with a message already written. No API, no account setup.
2. Replies. With Meta's WhatsApp Cloud API connected (WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_VERIFY_TOKEN and
   WHATSAPP_APP_SECRET in the environment), messages shoppers send arrive at the webhook below and are answered:
   by the AI beauty advisor when it is configured (advisor.py), by a catalogue search when it is not. Order
   questions are answered only for the phone number the order was placed with. "Talk to a person" hands the
   conversation to the team, who reply from the admin.
3. Order updates. A shopper who ticks the box at checkout gets confirmation, shipped and delivered messages.
   WhatsApp only lets a business start a conversation with a message template it has approved, so these use the
   templates named in settings; they must exist in the store's WhatsApp Manager.

Free-form messages (everything except templates) may only be sent within 24 hours of the shopper's last
message: WhatsApp's rule, enforced here before sending.
"""
import hashlib
import hmac
import json
import logging
import re
from datetime import timedelta
from typing import Annotated
from urllib.parse import quote

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import defaults
from .config import get_settings
from .content import setting
from .database import SessionLocal, get_db
from .models import Order, Product, User, WhatsAppContact, WhatsAppMessage, now
from .schemas import as_utc
from .security import admin_user

log = logging.getLogger(__name__)
whatsapp_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

WINDOW = timedelta(hours=24)
STOP_WORDS = {"stop", "unsubscribe", "stop all", "cancel messages"}
START_WORDS = {"start", "subscribe", "unstop"}
MENU_WORDS = {"menu", "hi", "hello", "hey", "salam", "assalam o alaikum", "aoa", "start over", "bot"}
ORDER_NUMBER = re.compile(r"\bKALI-[A-Z0-9]{6,10}\b", re.IGNORECASE)
# Narrow on purpose: "do you offer free shipping?" is a question for the advisor, not an order lookup, and
# "a gift for someone" is not a request for a person.
ORDER_INTENT = re.compile(r"\b(track(ing)?|where('s| is) my (order|parcel|package)|my order|order status|my parcel)\b", re.IGNORECASE)
HUMAN_INTENT = re.compile(r"\b(agent|human|representative|complain\w*|refund|damaged|wrong (item|product|order)|real person|"
                          r"(talk|speak|chat) (to|with) (a |some)?(person|someone|staff|member)|customer (care|service|support))\b", re.IGNORECASE)
ORDER_STATUS = {"confirmed": "confirmed and being prepared", "processing": "being packed", "shipped": "on its way", "delivered": "delivered",
                "cancelled": "cancelled", "refunded": "refunded"}
# Order events that have a template, and the setting key naming it.
EVENTS = ("confirmed", "shipped", "delivered")


# --- configuration -------------------------------------------------------------------------------------------

def cfg(db: Session) -> dict:
    stored = setting(db, "whatsapp", {}) or {}
    return {**defaults.WHATSAPP, **stored, "templates": {**defaults.WHATSAPP["templates"], **(stored.get("templates") or {})}}


def api_configured() -> bool:
    env = get_settings()
    return all(value.strip() for value in (env.whatsapp_token, env.whatsapp_phone_id, env.whatsapp_verify_token, env.whatsapp_app_secret))


def digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def normalise(phone: str | None, country_code: str = "") -> str | None:
    """A phone number as WhatsApp wants it: digits only, with the country code, no leading zeros or plus.
    A local number (leading 0) can only be completed when the store has set its country code."""
    raw = (phone or "").strip()
    number = digits(raw)
    if not number: return None
    if raw.startswith("+"): pass
    elif number.startswith("00"): number = number[2:]
    elif number.startswith("0"):
        code = digits(country_code)
        if not code: return None
        number = code + number.lstrip("0")
    return number if 8 <= len(number) <= 15 else None


def chat_number(db: Session) -> str | None:
    """The store's WhatsApp number as entered in settings: in full, with the country code."""
    settings = cfg(db)
    number = digits(str(settings.get("number") or ""))
    return number if settings.get("enabled", True) and 8 <= len(number) <= 15 else None


def public(db: Session) -> dict:
    """What the clients need: the chat link (when a number is set) and whether order updates can be offered."""
    settings = cfg(db)
    number = chat_number(db)
    return {"number": number, "link": f"https://wa.me/{number}" if number else None,
            "prefill": str(settings.get("prefill") or ""), "product_prefill": str(settings.get("product_prefill") or ""),
            "order_updates": api_configured() and bool(settings.get("enabled", True)) and bool(settings.get("order_updates", True))}


def site(path: str = "") -> str:
    return f"{get_settings().public_url.rstrip('/')}{path}"


def absolute(text: str) -> str:
    """The advisor writes site paths (/shade-passport); in a chat they must be full links."""
    return re.sub(r"(?<![\w/:.])/(?=[a-z][\w\-/]*)", site("/"), text)


# --- the Cloud API -------------------------------------------------------------------------------------------

class WhatsAppError(Exception):
    pass


class WhatsApp:
    """The few Cloud API calls the store uses. Docs: developers.facebook.com/docs/whatsapp/cloud-api."""

    def __init__(self, token: str, phone_id: str, base: str, client: httpx.Client | None = None):
        self.url = f"{base.rstrip('/')}/{phone_id}/messages"
        self.http = client or httpx.Client(timeout=30)
        self.headers = {"authorization": f"Bearer {token}", "content-type": "application/json"}

    def _send(self, to: str, body: dict) -> str | None:
        try:
            response = self.http.post(self.url, headers=self.headers, json={"messaging_product": "whatsapp", "recipient_type": "individual", "to": to, **body})
        except httpx.HTTPError as error:
            raise WhatsAppError(f"WhatsApp unreachable: {error}") from error
        if response.status_code >= 400:
            try: detail = response.json().get("error", {}).get("message") or response.text
            except ValueError: detail = response.text
            raise WhatsAppError(f"{response.status_code}: {str(detail)[:240]}")
        messages = response.json().get("messages") or []
        return messages[0].get("id") if messages else None

    def text(self, to: str, body: str) -> str | None:
        return self._send(to, {"type": "text", "text": {"body": body[:4000], "preview_url": True}})

    def image(self, to: str, link: str, caption: str) -> str | None:
        return self._send(to, {"type": "image", "image": {"link": link, "caption": caption[:1000]}})

    def buttons(self, to: str, body: str, options: list[tuple[str, str]]) -> str | None:
        rows = [{"type": "reply", "reply": {"id": key, "title": title[:20]}} for key, title in options[:3]]
        return self._send(to, {"type": "interactive", "interactive": {"type": "button", "body": {"text": body[:1000]}, "action": {"buttons": rows}}})

    def template(self, to: str, name: str, language: str, params: list[str]) -> str | None:
        components = [{"type": "body", "parameters": [{"type": "text", "text": str(value)[:500]} for value in params]}] if params else []
        return self._send(to, {"type": "template", "template": {"name": name, "language": {"code": language}, "components": components}})


def whatsapp() -> WhatsApp:
    env = get_settings()
    return WhatsApp(env.whatsapp_token.strip(), env.whatsapp_phone_id.strip(), env.whatsapp_api_url)


# --- records ---------------------------------------------------------------------------------------------------

def contact_for(db: Session, wa_id: str, name: str | None = None) -> WhatsAppContact:
    contact = db.scalar(select(WhatsAppContact).where(WhatsAppContact.wa_id == wa_id))
    if contact is None:
        contact = WhatsAppContact(wa_id=wa_id, name=(name or "")[:120] or None)
        db.add(contact); db.flush()
    elif name and not contact.name: contact.name = name[:120]
    return contact


def window_open(contact: WhatsAppContact) -> bool:
    return contact.last_inbound_at is not None and as_utc(contact.last_inbound_at) > now() - WINDOW


def deliver(db: Session, contact: WhatsAppContact, kind: str, body: str, send, *, order_number: str | None = None, products: list[str] | None = None) -> WhatsAppMessage:
    """Sends one message and records it, whatever happened: a failure is kept with its reason, never raised."""
    row = WhatsAppMessage(wa_id=contact.wa_id, direction="out", kind=kind, body=body, order_number=order_number, products=products or [])
    try:
        row.provider_id = send(whatsapp()); row.status = "sent"
    except WhatsAppError as error:
        log.warning("WhatsApp send to %s failed: %s", contact.wa_id, error)
        row.status = "failed"; row.error = str(error)[:300]
    db.add(row); db.commit()
    return row


def say(db: Session, contact: WhatsAppContact, body: str, **extra) -> WhatsAppMessage:
    return deliver(db, contact, "text", body, lambda api: api.text(contact.wa_id, body), **extra)


def menu(db: Session, contact: WhatsAppContact, body: str) -> WhatsAppMessage:
    options = [("menu_products", "Find a product"), ("menu_order", "Track my order"), ("menu_human", "Talk to a person")]
    return deliver(db, contact, "buttons", body, lambda api: api.buttons(contact.wa_id, body, options))


# --- answering -------------------------------------------------------------------------------------------------

def orders_for(db: Session, wa_id: str, country_code: str) -> list[Order]:
    """Orders placed with this phone number, newest first. The phone is the proof: nothing else unlocks an order."""
    rows = db.scalars(select(Order).where(Order.phone.is_not(None)).order_by(Order.created_at.desc()).limit(400)).all()
    return [order for order in rows if normalise(order.phone, country_code) == wa_id]


def order_line(order: Order) -> str:
    line = f"Order {order.number} is {ORDER_STATUS.get(order.status, order.status)}."
    if order.status == "shipped" and order.tracking_url: line += f" Track it: {order.tracking_url}"
    return line


def answer_order(db: Session, contact: WhatsAppContact, text: str, country_code: str) -> None:
    mine = orders_for(db, contact.wa_id, country_code)
    asked = ORDER_NUMBER.search(text)
    if asked:
        match = next((order for order in mine if order.number == asked.group(0).upper()), None)
        if match: say(db, contact, order_line(match), order_number=match.number)
        # Deliberately the same answer whether the order does not exist or belongs to another number.
        else: say(db, contact, f"I can't find that order under this WhatsApp number. You can see all your orders here: {site('/account/orders')}")
        return
    if not mine:
        say(db, contact, f"I don't see an order placed with this number. You can check your orders here: {site('/account/orders')}")
        return
    lines = [order_line(order) for order in mine[:3]]
    say(db, contact, "\n".join(lines), order_number=mine[0].number)


def advisor_reply(db: Session, contact: WhatsAppContact, history: list[WhatsAppMessage]) -> dict:
    """The AI advisor's answer to this conversation (tests replace this)."""
    from .advisor import client, run_advisor
    from .schemas import AdvisorIn, AdvisorTurn
    turns = [AdvisorTurn(role="user" if row.direction == "in" else "assistant", content=(row.body or "...")[:4000], products=list(row.products or [])[:8])
             for row in history if row.kind in ("text", "image") and (row.body or "").strip()]
    user = db.get(User, contact.user_id) if contact.user_id else None
    return run_advisor(db, AdvisorIn(messages=turns[-16:]), user, client())


def search_reply(db: Session, text: str) -> dict:
    """Without the AI advisor: the closest products to what was asked, from the same search the site uses."""
    from .advisor import Toolbox
    tools = Toolbox(db, None, [])
    found = json.loads(tools.search({"query": text}))["products"][:3]
    tools.show({"items": [{"slug": row["slug"]} for row in found]})
    return {"reply": "Here is what I found:" if tools.cards else "", "products": tools.cards}


def send_products(db: Session, contact: WhatsAppContact, cards: list[dict]) -> None:
    for card in cards[:3]:
        product = card["product"]
        shade = f" in {card['shade_name']}" if card.get("shade_name") else ""
        caption = f"*{product['name']}*{shade} · ${product['price']:,.2f}"
        if card.get("reason"): caption += f"\n{card['reason']}"
        caption += f"\n{site('/product/' + product['slug'])}"
        image = product.get("image_url") or ""
        link = image if image.startswith("https://") else site(image) if image.startswith("/") else ""
        # WhatsApp fetches the picture itself, so it has to be on a public https address.
        if link.startswith("https://"): deliver(db, contact, "image", caption, lambda api, link=link, caption=caption: api.image(contact.wa_id, link, caption), products=[product["slug"]])
        else: say(db, contact, caption, products=[product["slug"]])


def replies_today(db: Session, wa_id: str) -> int:
    return int(db.scalar(select(func.count()).select_from(WhatsAppMessage).where(
        WhatsAppMessage.wa_id == wa_id, WhatsAppMessage.direction == "out", WhatsAppMessage.created_at >= now() - WINDOW)) or 0)


def respond(wa_id: str, text: str, button: str | None = None) -> None:
    """Answers one inbound message (already recorded). Runs after the webhook has returned."""
    with SessionLocal() as db:
        settings = cfg(db)
        contact = contact_for(db, wa_id)
        country = str(settings.get("default_country_code") or "")
        words = text.strip().lower()
        try:
            if words in STOP_WORDS:
                contact.opted_out = True; db.commit()
                say(db, contact, "You won't get any more messages from us here. Reply START to turn them back on.")
                return
            if words in START_WORDS:
                contact.opted_out = False; db.commit()
                say(db, contact, "Welcome back. Ask me about products, shades or your order.")
                return
            if button == "menu_human" or (button is None and HUMAN_INTENT.search(text)):
                contact.needs_human = True; db.commit()
                say(db, contact, str(settings.get("handoff") or defaults.WHATSAPP["handoff"]))
                return
            # Someone on the team is handling this conversation: stay quiet until the shopper asks for the menu.
            if contact.needs_human and words not in MENU_WORDS and button is None: return
            if contact.needs_human: contact.needs_human = False; db.commit()
            if not settings.get("advisor", True): return
            if replies_today(db, wa_id) >= int(settings.get("daily_reply_limit", 40) or 40): return
            if button == "menu_order" or ORDER_NUMBER.search(text) or (button is None and ORDER_INTENT.search(text)):
                answer_order(db, contact, text, country)
                return
            if button == "menu_products":
                say(db, contact, "Tell me what you are looking for, for example: a long-wear red lipstick, or a serum for dry skin.")
                return
            if words in MENU_WORDS or not words:
                menu(db, contact, str(settings.get("welcome") or defaults.WHATSAPP["welcome"]))
                return
            from .advisor import advisor_enabled
            if advisor_enabled():
                history = list(reversed(db.scalars(select(WhatsAppMessage).where(WhatsAppMessage.wa_id == wa_id, WhatsAppMessage.created_at >= now() - WINDOW)
                                                   .order_by(WhatsAppMessage.created_at.desc(), WhatsAppMessage.id.desc()).limit(16)).all()))
                answer = advisor_reply(db, contact, history)
            else:
                answer = search_reply(db, text)
            cards = answer.get("products") or []
            if answer.get("reply"): say(db, contact, absolute(answer["reply"]), products=[card["slug"] for card in cards])
            send_products(db, contact, cards)
            if not answer.get("reply") and not cards:
                menu(db, contact, f"I couldn't find that. You can browse everything here: {site('/shop')}")
        except Exception:  # noqa: BLE001 -- a reply that fails must never take the webhook worker down
            log.exception("WhatsApp reply to %s failed", wa_id)
            db.rollback()


# --- order updates ---------------------------------------------------------------------------------------------

def notify_order(order_id: int, event: str) -> None:
    """Sends the template for an order event to a shopper who asked for WhatsApp updates. Never raises."""
    if event not in EVENTS or not api_configured(): return
    with SessionLocal() as db:
        try:
            order = db.get(Order, order_id)
            settings = cfg(db)
            if not order or not order.whatsapp_opt_in or not settings.get("enabled", True) or not settings.get("order_updates", True): return
            wa_id = normalise(order.phone, str(settings.get("default_country_code") or ""))
            name = str(settings["templates"].get(event) or "").strip()
            if not wa_id or not name: return
            contact = contact_for(db, wa_id, (order.shipping_address or {}).get("first_name"))
            if order.user_id and not contact.user_id: contact.user_id = order.user_id
            if contact.opted_out: db.commit(); return
            already = db.scalar(select(WhatsAppMessage.id).where(WhatsAppMessage.wa_id == wa_id, WhatsAppMessage.kind == f"template:{event}",
                                                                 WhatsAppMessage.order_number == order.number, WhatsAppMessage.status != "failed"))
            if already: db.commit(); return
            first = (order.shipping_address or {}).get("first_name") or "there"
            link = order.tracking_url if event == "shipped" and order.tracking_url else site(f"/account/orders/{order.number}")
            params = [first, order.number, link]
            language = str(settings.get("template_language") or "en")
            deliver(db, contact, f"template:{event}", f"[{name}] {first} · {order.number} · {link}",
                    lambda api: api.template(wa_id, name, language, params), order_number=order.number)
        except Exception:  # noqa: BLE001
            log.exception("WhatsApp order update failed for order %s", order_id)
            db.rollback()


# --- webhook ---------------------------------------------------------------------------------------------------

@whatsapp_router.get("/whatsapp/webhook", include_in_schema=False)
def verify_webhook(mode: str | None = Query(None, alias="hub.mode"), token: str | None = Query(None, alias="hub.verify_token"),
                   challenge: str | None = Query(None, alias="hub.challenge")):
    """Meta calls this once when the webhook is saved: echo the challenge if the verify token matches."""
    expected = get_settings().whatsapp_verify_token.strip()
    if not expected or mode != "subscribe" or not token or not hmac.compare_digest(token, expected): raise HTTPException(403, "Verification failed")
    return PlainTextResponse(challenge or "")


def signed(raw: bytes, header: str | None) -> bool:
    secret = get_settings().whatsapp_app_secret.strip()
    if not secret or not header or not header.startswith("sha256="): return False
    return hmac.compare_digest(header[7:], hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest())


@whatsapp_router.post("/whatsapp/webhook", include_in_schema=False)
async def receive(request: Request, background: BackgroundTasks, db: Db):
    """Messages shoppers send, and delivery receipts for ours. Only requests signed with the app secret count."""
    if not api_configured(): raise HTTPException(503, "WhatsApp is not connected")
    raw = await request.body()
    if not signed(raw, request.headers.get("x-hub-signature-256")): raise HTTPException(403, "Bad signature")
    try: payload = json.loads(raw)
    except ValueError: raise HTTPException(400, "Not JSON")
    ours = get_settings().whatsapp_phone_id.strip()
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            if str((value.get("metadata") or {}).get("phone_number_id") or ours) != ours: continue  # another number on the same app
            names = {str(c.get("wa_id")): (c.get("profile") or {}).get("name") for c in value.get("contacts") or []}
            for status in value.get("statuses") or []:
                row = db.scalar(select(WhatsAppMessage).where(WhatsAppMessage.provider_id == str(status.get("id"))))
                if row and status.get("status") in ("sent", "delivered", "read", "failed"):
                    row.status = status["status"]
                    if status["status"] == "failed": row.error = str(((status.get("errors") or [{}])[0]).get("title") or "failed")[:300]
            for message in value.get("messages") or []:
                wa_id, provider_id = digits(str(message.get("from") or "")), str(message.get("id") or "")
                if not wa_id or not provider_id: continue
                if db.scalar(select(WhatsAppMessage.id).where(WhatsAppMessage.provider_id == provider_id)): continue  # Meta retries
                kind = str(message.get("type") or "")
                button = None
                if kind == "text": text = str((message.get("text") or {}).get("body") or "")
                elif kind == "interactive":
                    reply = (message.get("interactive") or {}).get("button_reply") or (message.get("interactive") or {}).get("list_reply") or {}
                    button, text = str(reply.get("id") or "") or None, str(reply.get("title") or "")
                elif kind == "button": text = str((message.get("button") or {}).get("text") or "")
                else: text = ""  # a photo, a voice note, a location: nothing we read
                contact = contact_for(db, wa_id, names.get(wa_id))
                contact.last_inbound_at = now()
                db.add(WhatsAppMessage(wa_id=wa_id, direction="in", kind="text" if text else kind[:20] or "other", body=text[:4000], provider_id=provider_id, status="received"))
                db.commit()
                background.add_task(respond, wa_id, text, button)
    db.commit()
    return {"ok": True}


# --- admin -----------------------------------------------------------------------------------------------------

def message_out(row: WhatsAppMessage) -> dict:
    return {"id": row.id, "direction": row.direction, "kind": row.kind, "body": row.body, "status": row.status, "error": row.error,
            "order_number": row.order_number, "created_at": row.created_at}


def contact_out(contact: WhatsAppContact, last: WhatsAppMessage | None = None) -> dict:
    return {"wa_id": contact.wa_id, "name": contact.name, "needs_human": contact.needs_human, "opted_out": contact.opted_out,
            "last_inbound_at": contact.last_inbound_at, "can_reply": window_open(contact), "user_id": contact.user_id,
            "last_message": message_out(last) if last else None}


@whatsapp_router.get("/admin/whatsapp")
def admin_whatsapp(db: Db, _: User = Depends(admin_user)):
    """Setup state and a few numbers. Never returns a secret."""
    env, settings = get_settings(), cfg(db)
    missing = [name for name, value in (("WHATSAPP_TOKEN", env.whatsapp_token), ("WHATSAPP_PHONE_ID", env.whatsapp_phone_id),
                                        ("WHATSAPP_VERIFY_TOKEN", env.whatsapp_verify_token), ("WHATSAPP_APP_SECRET", env.whatsapp_app_secret)) if not value.strip()]
    since = now() - WINDOW
    from .advisor import advisor_enabled
    return {"connected": not missing, "missing": missing, "number": chat_number(db), "link": public(db)["link"],
            "webhook_url": site(f"{env.api_prefix}/whatsapp/webhook"), "webhook_is_https": env.public_url.startswith("https://"),
            "advisor": "ai" if advisor_enabled() else "search", "templates": settings["templates"],
            "country_code_set": bool(digits(str(settings.get("default_country_code") or ""))),
            "contacts": int(db.scalar(select(func.count()).select_from(WhatsAppContact)) or 0),
            "waiting": int(db.scalar(select(func.count()).select_from(WhatsAppContact).where(WhatsAppContact.needs_human.is_(True))) or 0),
            "messages_24h": int(db.scalar(select(func.count()).select_from(WhatsAppMessage).where(WhatsAppMessage.created_at >= since)) or 0),
            "failed_24h": int(db.scalar(select(func.count()).select_from(WhatsAppMessage).where(WhatsAppMessage.created_at >= since, WhatsAppMessage.status == "failed")) or 0)}


@whatsapp_router.get("/admin/whatsapp/conversations")
def admin_conversations(db: Db, _: User = Depends(admin_user), waiting: bool = False, limit: int = Query(50, ge=1, le=200)):
    """Conversations, those waiting for a person first, then the most recent."""
    stmt = select(WhatsAppContact)
    if waiting: stmt = stmt.where(WhatsAppContact.needs_human.is_(True))
    contacts = db.scalars(stmt.order_by(WhatsAppContact.needs_human.desc(), WhatsAppContact.last_inbound_at.desc().nullslast(), WhatsAppContact.id.desc()).limit(limit)).all()
    rows = []
    for contact in contacts:
        last = db.scalar(select(WhatsAppMessage).where(WhatsAppMessage.wa_id == contact.wa_id).order_by(WhatsAppMessage.created_at.desc(), WhatsAppMessage.id.desc()).limit(1))
        rows.append(contact_out(contact, last))
    return rows


def contact_or_404(db: Session, wa_id: str) -> WhatsAppContact:
    contact = db.scalar(select(WhatsAppContact).where(WhatsAppContact.wa_id == digits(wa_id)))
    if not contact: raise HTTPException(404, "Conversation not found")
    return contact


@whatsapp_router.get("/admin/whatsapp/conversations/{wa_id}")
def admin_conversation(wa_id: str, db: Db, _: User = Depends(admin_user)):
    contact = contact_or_404(db, wa_id)
    rows = db.scalars(select(WhatsAppMessage).where(WhatsAppMessage.wa_id == contact.wa_id).order_by(WhatsAppMessage.created_at.desc(), WhatsAppMessage.id.desc()).limit(200)).all()
    return {"contact": contact_out(contact), "messages": [message_out(row) for row in reversed(rows)]}


class ReplyIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


@whatsapp_router.post("/admin/whatsapp/conversations/{wa_id}/reply")
def admin_reply(wa_id: str, data: ReplyIn, db: Db, _: User = Depends(admin_user)):
    """A person on the team answers. Only possible within 24 hours of the shopper's last message."""
    if not api_configured(): raise HTTPException(503, "WhatsApp is not connected")
    contact = contact_or_404(db, wa_id)
    if contact.opted_out: raise HTTPException(409, "This shopper asked not to be messaged")
    if not window_open(contact): raise HTTPException(409, "More than 24 hours have passed since their last message, so WhatsApp only allows a template now")
    # Taking over: the automatic replies stay quiet until the conversation is marked done.
    contact.needs_human = True; db.commit()
    row = say(db, contact, data.body.strip())
    if row.status == "failed": raise HTTPException(502, f"WhatsApp did not accept the message: {row.error}")
    return message_out(row)


@whatsapp_router.post("/admin/whatsapp/conversations/{wa_id}/done")
def admin_done(wa_id: str, db: Db, _: User = Depends(admin_user)):
    """Hands the conversation back to the automatic replies."""
    contact = contact_or_404(db, wa_id)
    contact.needs_human = False; db.commit()
    return contact_out(contact)


def link_for_product(db: Session, product: Product) -> str | None:
    """The wa.me link that opens a chat about this product (used in emails and by the clients' own builders)."""
    details = public(db)
    if not details["link"]: return None
    text = details["product_prefill"].replace("{product}", product.name).replace("{url}", site(f"/product/{product.slug}"))
    return f"{details['link']}?text={quote(text)}"
