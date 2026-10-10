"""Catalog search: faceted filtering, relevance ranking with typo tolerance, autocomplete and
product recommendations.

The catalog is filtered and scored in Python over the active products. That is fast and simple
for a catalog in the hundreds or low thousands; past that, move `score` onto PostgreSQL full-text
search or a search service (Meilisearch, Typesense) behind the same response shape."""
import difflib
import math
import re
from datetime import timedelta
from typing import Annotated, Callable

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .database import get_db
from .models import AnalyticsEvent, Order, OrderItem, Product, now
from .beauty import clean_avoid, conflicts
from .schemas import ProductOut

search_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

WORD = re.compile(r"[a-z0-9]+")
SORTS = ("featured", "newest", "price_asc", "price_desc", "rating", "relevance")
# Which categories pair well, for "complete the look" when there is no purchase history yet.
COMPLEMENTS = {"Face": ["Lips", "Eyes", "Skin"], "Lips": ["Face", "Eyes"], "Eyes": ["Lips", "Face"], "Skin": ["Face", "Lips"]}
CATEGORY_ROUTES = {"Face": "/collections/face", "Lips": "/collections/lips", "Eyes": "/collections/eyes", "Skin": "/collections/skin"}


def words(text: str | None) -> list[str]:
    return WORD.findall((text or "").lower())


def split(value: str | None) -> list[str]:
    return [part.strip().lower() for part in (value or "").split(",") if part.strip()]


def fields(product: Product) -> list[tuple[list[str], float]]:
    """Searchable text per product, with a weight per field."""
    return [
        (words(product.name), 5.0),
        (words(product.product_type) + words(product.category) + words(" ".join(product.tags or [])) + words(product.finish)
         + words(product.brand.name if product.brand else None), 3.0),
        (words(" ".join(v.name for v in product.live_variants if v.shade_hex)), 2.0),
        (words(product.description) + words(" ".join(product.ingredients or [])) + words(" ".join(product.skin_types or [])), 1.0),
    ]


def token_score(token: str, product_fields: list[tuple[list[str], float]]) -> float:
    """Best match of one query token: exact word > prefix > close spelling."""
    best = 0.0
    for field_words, weight in product_fields:
        for word in field_words:
            if word == token: best = max(best, weight * 1.0)
            elif len(token) >= 2 and word.startswith(token): best = max(best, weight * 0.8)
            elif len(token) >= 4 and abs(len(word) - len(token)) <= 2 and difflib.SequenceMatcher(None, token, word).ratio() >= 0.84:
                best = max(best, weight * 0.5)
    return best


def score(product: Product, tokens: list[str]) -> float:
    """0 unless every token matches somewhere (AND semantics); otherwise the summed field weights."""
    product_fields = fields(product)
    total = 0.0
    for token in tokens:
        hit = token_score(token, product_fields)
        if not hit: return 0.0
        total += hit
    return total + (0.5 if product.is_bestseller else 0)


def vocabulary(products: list[Product]) -> set[str]:
    return {word for product in products for field_words, _ in fields(product) for word in field_words if len(word) > 2}


def correct(query: str, products: list[Product]) -> str | None:
    """A did-you-mean rewrite of `query`, or None when every word is already known or unfixable."""
    vocab = vocabulary(products); changed = False; fixed = []
    for token in words(query):
        if token in vocab or any(word.startswith(token) for word in vocab): fixed.append(token); continue
        close = difflib.get_close_matches(token, vocab, n=1, cutoff=0.72)
        if close: fixed.append(close[0]); changed = True
        else: fixed.append(token)
    return " ".join(fixed) if changed else None


def price_of(product: Product) -> float:
    return product.price


Filter = Callable[[Product], bool]


def facet_counts(products: list[Product], filters: dict[str, Filter], key: str, values: Callable[[Product], list[str]]) -> list[dict]:
    """Disjunctive facet counts: counts for one facet ignore that facet's own selection, so picking
    "matte" still shows how many "satin" products there are."""
    others = [check for name, check in filters.items() if name != key]
    counts: dict[str, int] = {}
    for product in products:
        if all(check(product) for check in others):
            for value in set(values(product)):
                counts[value] = counts.get(value, 0) + 1
    return [{"value": value, "count": count} for value, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))]


def brand_slug(product: Product) -> str:
    return product.brand.slug if product.brand else ""


@search_router.get("/products")
def products(db: Db, category: str | None = None, collection: str | None = None, q: str | None = Query(None, max_length=100),
             sort: str = Query("featured", pattern="^(featured|newest|price_asc|price_desc|rating|relevance)$"),
             page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100),
             finish: str | None = None, skin_type: str | None = None, tag: str | None = None,
             min_price: float | None = Query(None, ge=0), max_price: float | None = Query(None, ge=0),
             in_stock: bool = False, min_rating: float | None = Query(None, ge=0, le=5),
             brand: str | None = Query(None, max_length=600, description="Comma-separated brand slugs"),
             own: bool | None = Query(None, description="true: only Kali's own label; false: only brands Kali stocks"),
             slugs: str | None = Query(None, max_length=2000, description="Comma-separated slugs, returned in that order (recently viewed)"),
             avoid: str | None = Query(None, max_length=300, description="Comma-separated avoid-group keys; conflicting products are excluded")):
    catalog = list(db.scalars(select(Product).where(Product.active.is_(True)).order_by(Product.sort, Product.id)).all())

    if slugs:
        wanted = split(slugs)[:50]
        by_slug = {product.slug: product for product in catalog}
        items = [by_slug[slug] for slug in wanted if slug in by_slug]
        return {"items": [ProductOut.model_validate(p) for p in items], "page": 1, "pages": 1 if items else 0, "total": len(items), "facets": {}}

    # Categories match by name or slug ("Body Care" or "body-care"), so collection pages can pass their slug.
    from .catalog import slugify
    categories = [slugify(c) for c in split(category) if c != "all"]
    finishes, skin_types, tags, brands = split(finish), split(skin_type), split(tag), split(brand)
    filters: dict[str, Filter] = {}
    if categories: filters["category"] = lambda p: slugify(p.category) in categories
    if brands: filters["brand"] = lambda p: brand_slug(p) in brands
    if own is not None: filters["own"] = lambda p: bool(p.brand and p.brand.is_own) == own
    if collection == "new": filters["collection"] = lambda p: p.is_new
    if collection == "bestsellers": filters["collection"] = lambda p: p.is_bestseller
    # Minis (a product that names its full size) and discovery sets (a product that lists what is inside).
    if collection == "minis": filters["collection"] = lambda p: p.mini_of_id is not None
    if collection == "sets": filters["collection"] = lambda p: bool(p.contains)
    if collection == "minis-and-sets": filters["collection"] = lambda p: p.mini_of_id is not None or bool(p.contains)
    if finishes: filters["finish"] = lambda p: (p.finish or "") in finishes
    if skin_types: filters["skin_type"] = lambda p: bool(set(p.skin_types or []) & (set(skin_types) | {"all"}))
    if tags: filters["tag"] = lambda p: set(tags) <= set(p.tags or [])
    if min_price is not None or max_price is not None:
        filters["price"] = lambda p: (min_price is None or price_of(p) >= min_price) and (max_price is None or price_of(p) <= max_price)
    if in_stock: filters["in_stock"] = lambda p: p.stock > 0
    if min_rating is not None: filters["rating"] = lambda p: p.review_count > 0 and p.rating >= min_rating
    avoid_keys = clean_avoid(split(avoid))
    if avoid_keys: filters["avoid"] = lambda p: not conflicts(p, avoid_keys)

    query = (q or "").strip(); corrected = None; scores: dict[int, float] = {}
    pool = catalog
    if query:
        tokens = words(query)
        scores = {p.id: score(p, tokens) for p in catalog}
        pool = [p for p in catalog if scores[p.id] > 0]
        # Report the did-you-mean rewrite whenever a word is unknown, even if fuzzy matching already
        # found results, so the client can say "Showing results for ...".
        corrected = correct(query, catalog)
        if not pool:
            if corrected:
                tokens = words(corrected)
                scores = {p.id: score(p, tokens) for p in catalog}
                pool = [p for p in catalog if scores[p.id] > 0]

    matched = [p for p in pool if all(check(p) for check in filters.values())]
    effective_sort = "relevance" if query and sort == "featured" else sort
    orderings = {
        "featured": lambda p: (p.sort, p.id), "newest": lambda p: -p.id, "price_asc": lambda p: (p.price_cents, p.id),
        "price_desc": lambda p: (-p.price_cents, p.id), "rating": lambda p: (-p.rating, -p.review_count, p.id),
        "relevance": lambda p: (-scores.get(p.id, 0), p.sort, p.id),
    }
    matched.sort(key=orderings[effective_sort])
    total = len(matched)
    items = matched[(page - 1) * limit: page * limit]

    prices = [price_of(p) for p in pool if all(check(p) for name, check in filters.items() if name != "price")]
    names = {p.brand.slug: p.brand for p in pool if p.brand}
    facets = {
        "category": facet_counts(pool, filters, "category", lambda p: [p.category]),
        # Brand facet values are slugs; `label` is the brand name and `own` marks Kali's own label.
        "brand": [{**entry, "label": names[entry["value"]].name, "own": names[entry["value"]].is_own}
                  for entry in facet_counts(pool, filters, "brand", lambda p: [brand_slug(p)] if p.brand else [])],
        "finish": facet_counts(pool, filters, "finish", lambda p: [p.finish] if p.finish else []),
        "skin_type": facet_counts(pool, filters, "skin_type", lambda p: [s for s in (p.skin_types or []) if s != "all"]),
        "tag": facet_counts(pool, filters, "tag", lambda p: list(p.tags or [])),
        "price": {"min": min(prices) if prices else 0, "max": max(prices) if prices else 0},
    }
    return {"items": [ProductOut.model_validate(p) for p in items], "page": page, "pages": math.ceil(total / limit) if total else 0,
            "total": total, "facets": facets, "query": query or None, "corrected_query": corrected, "sort": effective_sort}


@search_router.get("/search/suggest")
def suggest(db: Db, q: str = Query(min_length=1, max_length=100), limit: int = Query(6, ge=1, le=10),
            avoid: str | None = Query(None, max_length=300)):
    """Autocomplete: top matching products, popular searches that start the same way, and categories.
    `avoid` drops products that conflict with the shopper's avoid list, as the product list does."""
    query = q.strip().lower(); tokens = words(query)
    avoid_keys = clean_avoid(split(avoid))
    catalog = [p for p in db.scalars(select(Product).where(Product.active.is_(True))).all() if not (avoid_keys and conflicts(p, avoid_keys))]
    ranked = sorted(((score(p, tokens), p) for p in catalog), key=lambda pair: (-pair[0], pair[1].sort))
    products = [p for s, p in ranked if s > 0][:limit]
    since = now() - timedelta(days=30)
    popular: dict[str, int] = {}
    for (props,) in db.execute(select(AnalyticsEvent.props).where(AnalyticsEvent.name == "search", AnalyticsEvent.created_at >= since)
                               .order_by(AnalyticsEvent.id.desc()).limit(3000)).all():
        term = str((props or {}).get("query", "")).strip().lower()
        if term.startswith(query) and term != query and len(term) <= 60: popular[term] = popular.get(term, 0) + 1
    queries = [term for term, _ in sorted(popular.items(), key=lambda item: -item[1])][:5]
    if len(queries) < 5:
        names = sorted({p.name.lower() for p in catalog if p.name.lower().startswith(query) and p.name.lower() not in queries})
        queries += names[:5 - len(queries)]
    from .content import live
    from .models import Category
    rows = db.scalars(live(select(Category), Category)).all()
    categories = [{"name": c.name, "route": c.route or f"/collections/{c.slug}"} for c in rows if c.name.lower().startswith(query)]
    from .models import Brand
    brand_rows = db.scalars(live(select(Brand), Brand)).all()
    brands = [{"name": b.name, "slug": b.slug, "route": f"/brands/{b.slug}", "is_own": b.is_own} for b in brand_rows
              if any(word.startswith(query) for word in [b.name.lower(), *words(b.name)])]
    return {"query": q, "products": [{"slug": p.slug, "name": p.name, "price": p.price, "image_url": p.image_url, "category": p.category,
                                      "product_type": p.product_type, "tone": p.tone, "shape": p.shape} for p in products],
            "queries": queries, "categories": categories, "brands": brands[:5],
            "corrected_query": None if products else correct(query, catalog)}


@search_router.get("/search/trending")
def trending(db: Db, limit: int = Query(10, ge=1, le=24), queries: int = Query(8, ge=0, le=20),
             avoid: str | None = Query(None, max_length=300)):
    """What the search panel shows before anything is typed: the most searched terms of the last 30 days
    (topped up with the merchant's `search.popular` list) and trending products (views, bag adds and units
    sold in the last 30 days, topped up with bestsellers and the featured order)."""
    from .content import setting
    from . import defaults
    since = now() - timedelta(days=30)
    avoid_keys = clean_avoid(split(avoid))
    catalog = [p for p in db.scalars(select(Product).where(Product.active.is_(True)).order_by(Product.sort, Product.id)).all()
               if not (avoid_keys and conflicts(p, avoid_keys))]
    by_id = {p.id: p for p in catalog}
    score: dict[int, float] = {}
    for name, props, product_id in db.execute(select(AnalyticsEvent.name, AnalyticsEvent.props, AnalyticsEvent.product_id)
                                              .where(AnalyticsEvent.name.in_(("product_view", "add_to_cart")), AnalyticsEvent.created_at >= since)
                                              .order_by(AnalyticsEvent.id.desc()).limit(20000)).all():
        pid = product_id or (props or {}).get("product_id")
        if isinstance(pid, int) and pid in by_id: score[pid] = score.get(pid, 0) + (3 if name == "add_to_cart" else 1)
    for pid, units in db.execute(select(OrderItem.product_id, func.sum(OrderItem.quantity)).join(Order, Order.id == OrderItem.order_id)
                                 .where(Order.created_at >= since, Order.status.not_in(("cancelled", "refunded"))).group_by(OrderItem.product_id)).all():
        if pid in by_id: score[pid] = score.get(pid, 0) + 5 * int(units or 0)
    ranked = sorted((p for p in catalog if score.get(p.id)), key=lambda p: (-score[p.id], p.sort, p.id))
    seen = {p.id for p in ranked}
    ranked += [p for p in catalog if p.is_bestseller and p.id not in seen]
    seen = {p.id for p in ranked}
    ranked += [p for p in catalog if p.id not in seen]
    counts: dict[str, int] = {}
    for (props,) in db.execute(select(AnalyticsEvent.props).where(AnalyticsEvent.name == "search", AnalyticsEvent.created_at >= since)
                               .order_by(AnalyticsEvent.id.desc()).limit(5000)).all():
        term = " ".join(str((props or {}).get("query", "")).strip().lower().split())
        if 2 <= len(term) <= 40: counts[term] = counts.get(term, 0) + 1
    terms = [term for term, _ in sorted(counts.items(), key=lambda item: (-item[1], item[0]))]
    for term in (setting(db, "search", defaults.SEARCH) or {}).get("popular", []):
        if str(term).strip().lower() not in terms: terms.append(str(term).strip().lower())
    return {"queries": terms[:queries], "products": [ProductOut.model_validate(p) for p in ranked[:limit]]}


@search_router.get("/products/{slug}/recommendations")
def recommendations(slug: str, db: Db, limit: int = Query(4, ge=1, le=12)):
    """"Complete the look": products bought in the same orders first, then bestsellers from the same
    and complementary categories. Only in-stock products are suggested."""
    product = db.scalar(select(Product).where(Product.slug == slug, Product.active.is_(True)))
    if not product: raise HTTPException(404, "Product not found")
    co_orders = select(OrderItem.order_id).join(Order, Order.id == OrderItem.order_id).where(
        OrderItem.product_id == product.id, Order.status.not_in(("cancelled",)))
    bought_with = db.execute(select(OrderItem.product_id, func.count(func.distinct(OrderItem.order_id)).label("n"))
                             .where(OrderItem.order_id.in_(co_orders), OrderItem.product_id != product.id)
                             .group_by(OrderItem.product_id).order_by(func.count(func.distinct(OrderItem.order_id)).desc()).limit(20)).all()
    catalog = {p.id: p for p in db.scalars(select(Product).where(Product.active.is_(True), Product.id != product.id)).all()}
    picked: list[Product] = []; strategy = []

    def take(candidates, label):
        added = False
        for candidate in candidates:
            if len(picked) >= limit: break
            if candidate and candidate.stock > 0 and candidate not in picked: picked.append(candidate); added = True
        if added: strategy.append(label)

    take([catalog.get(pid) for pid, _ in bought_with], "bought_together")
    rank = lambda p: (not p.is_bestseller, -p.rating, p.sort)
    take(sorted((p for p in catalog.values() if p.category in COMPLEMENTS.get(product.category, [])), key=rank), "complementary")
    take(sorted((p for p in catalog.values() if p.category == product.category), key=rank), "same_category")
    take(sorted(catalog.values(), key=rank), "bestsellers")
    return {"items": [ProductOut.model_validate(p) for p in picked], "strategy": strategy}
