"""AI beauty advisor: a Claude tool loop grounded in the live catalog.

Claude can only recommend what `search_products` / `get_product` return, respects the shopper's
avoid list (conflicting products are filtered out before Claude sees them), uses their Shade
Passport for shade advice, and shows products through `show_products`, which the client renders as
cards. Conversation state lives in the client; each request sends the recent text turns.

Configuration: ANTHROPIC_API_KEY (or `anthropic_api_key` in settings) enables it; ADVISOR_MODEL and
ADVISOR_EFFORT tune it. Without a key the endpoint answers 503 and the clients hide the feature.
"""
import json
import os
import time
from collections import defaultdict, deque
from typing import Annotated, Any

import anthropic
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .beauty import clean_avoid, conflicts, derive, match_product
from .config import get_settings
from .database import get_db
from .models import Product, User
from .schemas import AdvisorIn, ProductOut
from .security import optional_user

advisor_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

MAX_TOOL_ROUNDS = 6
MAX_CARDS = 4
_recent: dict[str, deque] = defaultdict(deque)

SYSTEM_PROMPT = """You are Kali's beauty advisor, chatting with a shopper on the Kali Cosmetics website or app. Kali makes high-performance makeup and skin-first skincare across Face, Lips, Eyes and Skin.

How to help:
- Understand what the shopper wants (a look, a concern, a shade, a routine, a gift), asking at most one short clarifying question when it genuinely changes the recommendation.
- Recommend only Kali products you have found with search_products or get_product in this conversation. Never invent products, shades, prices, ingredients or claims.
- When you recommend products, call show_products with 1-4 of them (the shopper sees them as cards with an add-to-bag button). For shaded products, pass the shade that suits them: use their Shade Passport match when you have one, and say it is a starting point.
- The shopper's avoid list is applied for you: search_products never returns products that conflict with it. Do not suggest workarounds that reintroduce avoided ingredients.
- Keep replies short and warm: a few sentences, plain text, no headings. Speak like a knowledgeable friend at a beauty counter, not a brochure.

Boundaries:
- You give cosmetic advice, not medical advice. For rashes, reactions, acne that hurts, or any skin condition, suggest a patch test and seeing a dermatologist or doctor, and keep product suggestions gentle.
- For orders, shipping, returns or account problems, point them to the account area or customer care at /contact rather than guessing.
- Stay on beauty and Kali. Politely steer other topics back."""

TOOLS: list[dict] = [
    {
        "name": "search_products",
        "description": "Search the Kali catalog. Returns in-stock products that fit the filters, with price, finish, skin types, tags, shades and rating. Products conflicting with the shopper's avoid list are already excluded.",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Free-text search, e.g. 'long-wear red lipstick' or 'serum for dry skin'."},
                "category": {"type": "string", "enum": ["Face", "Lips", "Eyes", "Skin"]},
                "finish": {"type": "string", "enum": ["matte", "satin", "natural", "dewy", "sheer", "shimmer", "gloss"]},
                "skin_type": {"type": "string", "enum": ["dry", "oily", "combination", "normal", "sensitive"]},
                "max_price": {"type": "number", "description": "Maximum price in US dollars."},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "get_product",
        "description": "Full details for one product by slug: description, what it does, how to use, ingredients, every shade with availability, and the shopper's best shade match when they have a Shade Passport.",
        "input_schema": {"type": "object", "properties": {"slug": {"type": "string"}}, "required": ["slug"], "additionalProperties": False},
    },
    {
        "name": "show_products",
        "description": "Show product cards to the shopper. Use once per reply when you recommend products. Each item needs a slug from search_products/get_product; add shade_name for shaded products and a one-line reason.",
        "input_schema": {
            "type": "object",
            "properties": {
                "items": {
                    "type": "array", "minItems": 1, "maxItems": MAX_CARDS,
                    "items": {
                        "type": "object",
                        "properties": {"slug": {"type": "string"}, "shade_name": {"type": "string"}, "reason": {"type": "string"}},
                        "required": ["slug", "reason"], "additionalProperties": False,
                    },
                },
            },
            "required": ["items"], "additionalProperties": False,
        },
    },
]


def api_key() -> str | None:
    return get_settings().anthropic_api_key or os.environ.get("ANTHROPIC_API_KEY") or None


def advisor_enabled() -> bool:
    return api_key() is not None


def client() -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=api_key(), timeout=90.0, max_retries=2)


def rate_limit(request: Request, user: User | None) -> None:
    key = f"user:{user.id}" if user else f"ip:{request.client.host if request.client else 'unknown'}"
    window = _recent[key]; now = time.time()
    while window and window[0] < now - 600: window.popleft()
    if len(window) >= get_settings().advisor_messages_per_10_min:
        raise HTTPException(429, "You've asked a lot of questions in a short time. Please try again in a few minutes.")
    window.append(now)


def product_summary(product: Product, profile: dict | None) -> dict:
    match = match_product(product, profile) if profile and profile.get("lab") else None
    return {
        "slug": product.slug, "name": product.name, "category": product.category, "type": product.product_type, "price": product.price,
        "finish": product.finish, "skin_types": product.skin_types, "tags": [t for t in (product.tags or []) if t not in ("complexion", "contour")],
        "rating": product.rating if product.review_count else None, "reviews": product.review_count,
        "shades": [v.name for v in product.live_variants if v.shade_hex and v.available],
        "your_match": {"shade": match["shade_name"], "fit": match["quality"]} if match else None,
    }


class Toolbox:
    """Executes the advisor's tools against the database for one request."""

    def __init__(self, db: Session, profile: dict | None, avoid: list[str]):
        self.db, self.profile, self.avoid = db, profile, avoid
        self.cards: list[dict] = []
        self.seen: set[str] = set()

    def run(self, name: str, args: dict[str, Any]) -> str:
        if name == "search_products": return self.search(args)
        if name == "get_product": return self.get(args)
        if name == "show_products": return self.show(args)
        raise ValueError(f"Unknown tool {name}")

    def search(self, args: dict) -> str:
        from .search import products as search_products
        result = search_products(db=self.db, category=args.get("category"), collection=None, q=args.get("query"), sort="featured",
                                 page=1, limit=8, finish=args.get("finish"), skin_type=args.get("skin_type"), tag=None,
                                 min_price=None, max_price=args.get("max_price"), in_stock=True, min_rating=None, brand=None, own=None, slugs=None,
                                 avoid=",".join(self.avoid) or None)
        rows = []
        for item in result["items"]:
            product = self.db.scalar(select(Product).where(Product.slug == item.slug))
            if product: rows.append(product_summary(product, self.profile)); self.seen.add(product.slug)
        note = f"Showing results for '{result['corrected_query']}'. " if result.get("corrected_query") else ""
        return json.dumps({"note": note + ("No matching products." if not rows else ""), "products": rows})

    def get(self, args: dict) -> str:
        product = self.db.scalar(select(Product).where(Product.slug == str(args.get("slug", "")), Product.active.is_(True)))
        if not product: return json.dumps({"error": "No product with that slug. Search first."})
        self.seen.add(product.slug)
        clash = conflicts(product, self.avoid)
        detail = {**product_summary(product, self.profile), "description": product.description, "what_it_does": product.what_it_does,
                  "how_to_use": product.how_to_use, "ingredients": product.ingredients,
                  "all_shades": [{"name": v.name, "in_stock": v.available} for v in product.live_variants if v.shade_hex],
                  "conflicts_with_avoid_list": [c["label"] for c in clash]}
        return json.dumps(detail)

    def show(self, args: dict) -> str:
        shown = []
        for item in (args.get("items") or [])[:MAX_CARDS]:
            slug = str(item.get("slug", ""))
            product = self.db.scalar(select(Product).where(Product.slug == slug, Product.active.is_(True)))
            if not product or slug in {c["slug"] for c in self.cards}: continue
            if conflicts(product, self.avoid): continue  # never show an avoided product, whatever the model asked for
            shade = next((v for v in product.live_variants if v.shade_hex and v.name.lower() == str(item.get("shade_name", "")).lower()), None)
            if shade is None and self.profile and self.profile.get("lab"):
                match = match_product(product, self.profile)
                shade = next((v for v in product.live_variants if match and v.id == match["variant_id"]), None)
            self.cards.append({"slug": slug, "reason": str(item.get("reason", ""))[:200], "shade_hex": shade.shade_hex if shade else None,
                               "shade_name": shade.name if shade else None, "product": ProductOut.model_validate(product).model_dump(mode="json")})
            shown.append(slug)
        return json.dumps({"shown": shown, "note": "The shopper can now see these cards." if shown else "Nothing shown: use slugs from search results."})


def shopper_context(profile: dict | None, avoid: list[str], context: Product | None, db: Session) -> str:
    lines = ["About this shopper:"]
    if profile and profile.get("depth"):
        lines.append(f"- Shade Passport: {profile['depth']} skin, {profile['undertone']} undertone (source: {profile.get('source', 'unknown')}).")
    else:
        lines.append("- No Shade Passport yet. For shade questions you can suggest the Shade Passport at /shade-passport.")
    if profile and profile.get("skin_type"): lines.append(f"- Skin type: {profile['skin_type']}.")
    if profile and profile.get("concerns"): lines.append(f"- Concerns: {', '.join(profile['concerns'])}.")
    if profile and profile.get("finish"): lines.append(f"- Prefers a {profile['finish']} finish.")
    from .beauty import AVOID_GROUPS
    lines.append(f"- Avoids: {', '.join(AVOID_GROUPS[k]['label'] for k in avoid)}." if avoid else "- No ingredients to avoid.")
    if context: lines.append(f"- They are currently looking at {context.name} (slug {context.slug}).")
    return "\n".join(lines)


def build_messages(data: AdvisorIn) -> list[dict]:
    messages: list[dict] = []
    for turn in data.messages[-16:]:
        text = turn.content.strip()
        if turn.role == "assistant" and turn.products: text += f"\n\n[Products shown: {', '.join(turn.products)}]"
        if messages and messages[-1]["role"] == turn.role: messages[-1]["content"] += f"\n\n{text}"
        else: messages.append({"role": turn.role, "content": text})
    while messages and messages[0]["role"] != "user": messages.pop(0)
    if not messages or messages[-1]["role"] != "user": raise HTTPException(422, "The last message must be from the shopper")
    return messages


def run_advisor(db: Session, data: AdvisorIn, user: User | None, llm: Any) -> dict:
    """The tool loop. `llm` is an Anthropic client (injected so tests can pass a fake)."""
    profile = dict(user.beauty_profile) if user and user.beauty_profile else None
    if profile is None and data.profile is not None:
        profile = {**(derive(data.profile) if (data.profile.skin_hex or (data.profile.depth and data.profile.undertone)) else {}),
                   "skin_type": data.profile.skin_type, "concerns": data.profile.concerns, "finish": data.profile.finish,
                   "avoid": data.profile.avoid, "source": data.profile.source}
    avoid = clean_avoid((profile or {}).get("avoid"))
    context = db.scalar(select(Product).where(Product.slug == data.context_slug)) if data.context_slug else None
    tools = Toolbox(db, profile, avoid)
    messages = build_messages(data)
    settings = get_settings()
    system = [
        {"type": "text", "text": SYSTEM_PROMPT, "cache_control": {"type": "ephemeral"}},
        {"type": "text", "text": shopper_context(profile, avoid, context, db)},
    ]
    reply = ""
    for _ in range(MAX_TOOL_ROUNDS):
        response = llm.beta.messages.create(
            model=settings.advisor_model, max_tokens=16000, system=system, tools=TOOLS, messages=messages,
            output_config={"effort": settings.advisor_effort},
            betas=["server-side-fallback-2026-07-01"], fallbacks="default",
        )
        if response.stop_reason == "refusal":
            return {"reply": "I can't help with that one, but I'm happy to talk shades, formulas and routines.", "products": [], "refused": True}
        text = "".join(block.text for block in response.content if block.type == "text").strip()
        if text: reply = text
        tool_uses = [block for block in response.content if block.type == "tool_use"]
        if response.stop_reason != "tool_use" or not tool_uses: break
        messages.append({"role": "assistant", "content": response.content})
        results = []
        for block in tool_uses:
            try:
                results.append({"type": "tool_result", "tool_use_id": block.id, "content": tools.run(block.name, dict(block.input or {}))})
            except Exception as error:  # a bad tool call becomes an error result Claude can recover from
                results.append({"type": "tool_result", "tool_use_id": block.id, "content": f"Error: {error}", "is_error": True})
        messages.append({"role": "user", "content": results})
    if not reply and tools.cards: reply = "Here are a few I'd start with."
    if not reply: reply = "Sorry, I lost my train of thought there. Could you ask that again?"
    return {"reply": reply, "products": tools.cards, "refused": False}


@advisor_router.get("/advisor/status")
def status():
    return {"enabled": advisor_enabled()}


@advisor_router.post("/advisor/chat")
def chat(data: AdvisorIn, request: Request, db: Db, user: User | None = Depends(optional_user)):
    if not advisor_enabled(): raise HTTPException(503, "The beauty advisor is not configured")
    rate_limit(request, user)
    try:
        return run_advisor(db, data, user, client())
    except anthropic.RateLimitError:
        raise HTTPException(503, "The advisor is busy right now. Please try again in a moment.")
    except anthropic.APIConnectionError:
        raise HTTPException(503, "The advisor could not be reached. Please try again.")
    except anthropic.APIStatusError as error:
        raise HTTPException(502, f"The advisor had a problem ({error.status_code}). Please try again.")
