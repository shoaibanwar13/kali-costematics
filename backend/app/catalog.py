"""Variant rules shared by the API, the admin endpoints and the seeder."""
import re
import secrets

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Product, ProductVariant

DEFAULT_SHADE = "Default"

# What a bag or piece of jewellery is worn as (Product.wear_type): it drives the AI try-on and tells the clients
# the product is not a beauty product. Labels are for the admin and for prompts.
WEAR_TYPES = {
    "bag": "Bag", "necklace": "Necklace", "earrings": "Earrings", "ring": "Ring", "bracelet": "Bracelet or bangles",
    "anklet": "Anklet", "headpiece": "Headpiece (tikka, hair jewellery)", "jewellery_set": "Jewellery set",
}


def sku_for(slug: str, index: int | None) -> str:
    """`VELVET-VEIL-FOUNDATION-03` for a shade, `...-STD` for a shadeless product's default unit."""
    base = re.sub(r"[^A-Z0-9]+", "-", slug.upper()).strip("-")[:56] or "KALI"
    return f"{base}-{'STD' if index is None else f'{index + 1:02d}'}"


def unique_sku(db: Session, wanted: str, taken: set[str]) -> str:
    """Returns `wanted`, or a suffixed variant of it when another product already owns that SKU."""
    candidate = wanted
    while candidate in taken or db.scalar(select(ProductVariant.id).where(ProductVariant.sku == candidate)):
        candidate = f"{wanted[:57]}-{secrets.token_hex(3).upper()}"
    taken.add(candidate)
    return candidate


def sync_variants(db: Session, product: Product, specs: list[dict], *, deactivate_missing: bool = True) -> None:
    """Reconciles `product.variants` with `specs`.

    Each spec may carry `id`, `sku`, `name`, `shade_hex`, `stock`, `stock_for_new` (applied only when
    the spec creates a variant), `price_cents`, `image_url`, `sort`, `active`. A spec matches an existing variant by id, else by shade hex (NULL matching the default
    unit). `stock=None` leaves an existing variant's stock alone. Variants no spec matched are
    deactivated rather than deleted, because carts and past orders may still point at them."""
    existing = list(product.variants)
    by_id = {variant.id: variant for variant in existing if variant.id}
    by_hex = {variant.shade_hex.lower(): variant for variant in existing if variant.shade_hex}
    # Variants without a colour are sizes (or the single default unit): those match by name.
    plain = [variant for variant in existing if not variant.shade_hex]
    by_name = {variant.name.strip().lower(): variant for variant in plain}
    plain_specs = sum(1 for spec in specs if not spec.get("shade_hex"))
    taken: set[str] = {variant.sku for variant in existing}
    seen: set[int] = set()
    matched: set[int] = set()
    for index, spec in enumerate(specs):
        hex_value = spec.get("shade_hex") or None
        variant = by_id.get(spec.get("id")) if spec.get("id") else None
        if spec.get("id") and variant is None:
            raise HTTPException(422, f"Variant {spec['id']} does not belong to this product")
        if variant is None and hex_value: variant = by_hex.get(hex_value.lower())
        if variant is None and not hex_value:
            variant = by_name.get((spec.get("name") or DEFAULT_SHADE).strip().lower())
            # The one default unit keeps matching whatever it was renamed to (the single-variant payload).
            if variant is None and plain_specs == 1 and len(plain) == 1: variant = plain[0]
        if variant is not None and id(variant) in matched: variant = None
        if variant is not None: matched.add(id(variant))
        if variant is None:
            wanted = spec.get("sku") or sku_for(product.slug, index if hex_value else None)
            initial = spec.get("stock") if spec.get("stock") is not None else spec.get("stock_for_new")
            variant = ProductVariant(sku=unique_sku(db, wanted, taken), name=spec.get("name") or DEFAULT_SHADE,
                                     barcode=(spec.get("barcode") or "").strip().upper() or None,
                                     shade_hex=hex_value, stock=int(initial or 0))
            product.variants.append(variant)
        else:
            if spec.get("sku") and spec["sku"] != variant.sku:
                taken.discard(variant.sku); variant.sku = unique_sku(db, spec["sku"], taken)
            if spec.get("stock") is not None: variant.stock = int(spec["stock"])
            if "shade_hex" in spec: variant.shade_hex = hex_value
            if spec.get("name"): variant.name = spec["name"]
            if spec.get("barcode"): variant.barcode = spec["barcode"].strip().upper()
        if "price_cents" in spec: variant.price_cents = spec["price_cents"]
        if "image_url" in spec: variant.image_url = spec["image_url"]
        if spec.get("sort") is not None or variant.id is None: variant.sort = int(spec.get("sort") if spec.get("sort") is not None else index)
        elif "shade_hex" in spec: variant.sort = index
        if "active" in spec or "shade_hex" in spec: variant.active = bool(spec.get("active", True))
        if variant.id: seen.add(variant.id)
        else: seen.add(id(variant))
    if deactivate_missing:
        for variant in existing:
            if (variant.id or id(variant)) not in seen: variant.active = False


def specs_from_shades(shades: list[str], names: list[str], stock: int | None) -> list[dict]:
    """The legacy admin payload (`shades`, `shade_names`, `stock`) expressed as variant specs.

    With shades, `stock` seeds newly added shades only; existing shades keep their counts. Without
    shades, `stock` is the default unit's count, which is what that field always meant."""
    if not shades:
        return [{"shade_hex": None, "name": DEFAULT_SHADE, "stock": stock}]
    return [{"shade_hex": hex_value, "name": names[index] if index < len(names) and names[index] else f"Shade {index + 1:02d}",
             "stock_for_new": stock} for index, hex_value in enumerate(shades)]


def resolve_variant(product: Product, shade: str | None, variant_id: int | None = None) -> ProductVariant:
    """The variant a cart request refers to, by explicit id or by the shade hex the clients send.

    `Default` on a product that has shades means "whichever shade is in stock first", which is what
    quick-add buttons intend."""
    live = product.live_variants
    if variant_id is not None:
        match = next((variant for variant in live if variant.id == variant_id), None)
        if match is None: raise HTTPException(422, "Variant is not available for this product")
        return match
    if not live: raise HTTPException(409, f"{product.name} is not currently available")
    plain = [variant for variant in live if variant.shade_hex is None]
    if not shade or shade == DEFAULT_SHADE:
        # The default unit; for a product sold in sizes, the first size in stock.
        default = next((variant for variant in plain if variant.stock > 0), plain[0] if plain else None)
        return default or next((variant for variant in live if variant.stock > 0), live[0])
    wanted = shade.strip().lower()
    match = (next((variant for variant in live if (variant.shade_hex or "").lower() == wanted), None)
             or next((variant for variant in plain if variant.name.strip().lower() == wanted), None))
    if match is None: raise HTTPException(422, "That option is not available for this product")
    return match


def shade_key(variant: ProductVariant) -> str:
    """The value stored in cart/order `shade` columns and sent to clients: the colour's hex; `Default` for a
    product's single unit; the size's name ("2.6", "Small") when the product is sold in several sizes."""
    if variant.shade_hex: return variant.shade_hex
    product = variant.product
    sizes = [v for v in product.variants if v.shade_hex is None and v.active] if product is not None else []
    return variant.name if len(sizes) > 1 else DEFAULT_SHADE


BUILT_IN_CATEGORIES = ("Face", "Lips", "Eyes", "Skin")


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def resolve_category(db: Session, value: str) -> str:
    """The canonical category name for `value` (a name or slug, any case). Categories are whatever
    the merchant has created under Content -> Categories, plus the four built-in ones."""
    from .models import Category
    wanted = slugify(value)
    for category in db.scalars(select(Category)).all():
        if wanted in (slugify(category.name), slugify(category.slug)): return category.name
    for name in BUILT_IN_CATEGORIES:
        if wanted == slugify(name): return name
    raise HTTPException(422, f"Unknown category '{value}'. Add it under Content > Categories first.")


def resolve_brand(db: Session, value: str | int):
    """The brand for `value`: its id, slug or name (any case). Brands are whatever the merchant created
    under Content > Brands, including hidden ones, so a product can be prepared before its brand goes live."""
    from .models import Brand
    wanted = slugify(str(value))
    for brand in db.scalars(select(Brand).order_by(Brand.sort, Brand.id)).all():
        if wanted in (str(brand.id), slugify(brand.slug), slugify(brand.name)): return brand
    raise HTTPException(422, f"Unknown brand '{value}'. Add it under Content > Brands first.")


def own_brand(db: Session):
    """Kali's own label (the first brand marked is_own), which new products get when no brand is given."""
    from .models import Brand
    return db.scalar(select(Brand).where(Brand.is_own.is_(True)).order_by(Brand.sort, Brand.id).limit(1))
