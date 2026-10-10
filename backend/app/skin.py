"""Skin Check: a reading of the shopper's skin, the routine built from it, and a diary of past readings.

The reading happens on the shopper's device. The website measures a selfie in the browser (app/lib/skin.ts) and
sends only numbers: a 0-100 score per visible sign, never the photo. Those scores are estimates that depend on
light and camera, so they only ever *add* to what the shopper tells us about their skin; the answers lead.

The routine is built from the catalogue, one product per step, and every pick carries its reasons (the
ingredient that helps, the skin type it is made for) so the clients can explain it rather than just list it.
Nothing here is medical: a concern is something the shopper wants to improve the look of, not a diagnosis.
"""
import re
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from . import defaults
from .beauty import clean_avoid, conflicts
from .content import setting
from .database import get_db
from .models import Product, SkinCheck, User, now
from .schemas import ProductOut
from .security import admin_user, current_user

skin_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

SkinType = Literal["dry", "oily", "combination", "normal", "sensitive"]
Concern = Literal["redness", "dullness", "texture", "dark_spots", "fine_lines", "breakouts", "dehydration"]
# What the photo can show. `shine` hints at the skin type and `dark_circles` has no place in the Passport's
# concern list, so those two are signs only; the other four are also concerns.
SIGNS = ("redness", "shine", "texture", "dark_spots", "breakouts", "dark_circles")
SIGN_CONCERN = {"redness": "redness", "texture": "texture", "dark_spots": "dark_spots", "breakouts": "breakouts",
                "dark_circles": "dark_circles"}
# Order within a routine. `exfoliate` and `mask` are a few times a week, not daily.
STEPS = ("cleanse", "exfoliate", "prep", "treat", "eye", "moisturise", "protect", "mask")
WEEKLY = ("exfoliate", "mask")
MAX_CHECKS = 200  # per shopper; the oldest go first


class Scores(BaseModel):
    redness: int | None = Field(default=None, ge=0, le=100)
    shine: int | None = Field(default=None, ge=0, le=100)
    texture: int | None = Field(default=None, ge=0, le=100)
    dark_spots: int | None = Field(default=None, ge=0, le=100)
    breakouts: int | None = Field(default=None, ge=0, le=100)
    dark_circles: int | None = Field(default=None, ge=0, le=100)


class RoutineIn(BaseModel):
    skin_type: SkinType | None = None
    concerns: list[Concern] = Field(default=[], max_length=7)
    scores: Scores | None = None
    # Ingredient groups to keep out (beauty.AVOID_GROUPS keys), as in the Shade Passport.
    avoid: list[str] = Field(default=[], max_length=20)


class SkinCheckIn(RoutineIn):
    source: Literal["selfie", "quiz"] = "selfie"
    # How far the photo could be trusted (light, sharpness), and the client's note key about it.
    confidence: float | None = Field(default=None, ge=0, le=1)
    note: str | None = Field(default=None, max_length=60)
    # Also remember the skin type and concerns on the shopper's beauty profile.
    update_profile: bool = True


# --- what helps what ---------------------------------------------------------------------------------------

# Ingredients matched (case-insensitively, as substrings) against a product's ingredient list, and the concerns
# each is used for: the first is what it is best known for and counts in full, the rest count for less.
# Cosmetic use only; the clients word it as "helps the look of".
ACTIVES: list[dict] = [
    {"key": "niacinamide", "label": "Niacinamide", "patterns": ["niacinamide"], "helps": ["dark_spots", "texture", "breakouts", "redness", "dullness"]},
    {"key": "hyaluronic", "label": "Hyaluronic acid", "patterns": ["hyaluron"], "helps": ["dehydration", "fine_lines"]},
    {"key": "ceramides", "label": "Ceramides", "patterns": ["ceramide", "phytosphingosine"], "helps": ["dehydration", "redness"]},
    {"key": "panthenol", "label": "Panthenol (vitamin B5)", "patterns": ["panthenol"], "helps": ["redness", "dehydration"]},
    {"key": "centella", "label": "Centella", "patterns": ["centella", "madecassoside", "asiaticoside"], "helps": ["redness", "breakouts"]},
    {"key": "allantoin", "label": "Allantoin", "patterns": ["allantoin"], "helps": ["redness"]},
    {"key": "oat", "label": "Oat extract", "patterns": ["avena sativa", "colloidal oat"], "helps": ["redness"]},
    {"key": "beta_glucan", "label": "Beta-glucan", "patterns": ["beta-glucan", "beta glucan"], "helps": ["redness", "dehydration"]},
    {"key": "squalane", "label": "Squalane", "patterns": ["squalane"], "helps": ["dehydration"]},
    {"key": "peptides", "label": "Peptides", "patterns": ["peptide"], "helps": ["fine_lines"]},
    {"key": "retinoids", "label": "Retinoids", "patterns": ["retinol", "retinal", "retinyl", "bakuchiol"], "helps": ["fine_lines", "texture", "dark_spots"]},
    {"key": "vitamin_c", "label": "Vitamin C", "patterns": ["ascorb", "vitamin c"], "helps": ["dullness", "dark_spots"]},
    {"key": "salicylic", "label": "Salicylic acid", "patterns": ["salicylic", "salix alba", "betaine salicylate"], "helps": ["breakouts", "texture"]},
    {"key": "exfoliating_acids", "label": "Exfoliating acids", "patterns": ["glycolic", "lactic acid", "mandelic", "gluconolactone", "lactobionic"], "helps": ["texture", "dullness"]},
    {"key": "azelaic", "label": "Azelaic acid", "patterns": ["azelaic"], "helps": ["redness", "breakouts", "dark_spots"]},
    {"key": "brighteners", "label": "Brightening actives", "patterns": ["tranexamic", "arbutin", "kojic", "glycyrrhiza", "licorice"], "helps": ["dark_spots", "dullness"]},
    {"key": "caffeine", "label": "Caffeine", "patterns": ["caffeine"], "helps": ["dark_circles"]},
    {"key": "spf", "label": "Sun filters", "patterns": ["zinc oxide", "titanium dioxide", "avobenzone", "octocrylene", "tinosorb", "uvinul", "octinoxate", "homosalate"], "helps": ["dark_spots", "fine_lines"]},
]
# Kept for the evening: they make skin more sensitive to the sun.
NIGHT_ONLY = {"retinoids", "exfoliating_acids"}

# A product's place in a routine, read from its name and type when an admin has not set `routine_step`.
# Order matters: an "SPF serum" protects, a "cleansing balm" cleanses.
STEP_PATTERNS: list[tuple[str, str]] = [
    ("protect", r"\bspf\b|sunscreen|sun screen|sunblock|sun cream"),
    ("cleanse", r"cleans|face wash|micellar|make-?up remover"),
    ("exfoliate", r"exfoli|\bpeel|scrub|resurfac"),
    ("mask", r"\bmask\b|\bmasque\b"),
    ("eye", r"\beye (cream|gel|serum|balm)|under-?eye"),
    ("prep", r"essence|toner|tonic|\bmist\b"),
    ("treat", r"serum|concentrate|ampoule|booster|treatment|retinol"),
    ("moisturise", r"cream|moistur|lotion|\bbalm\b|emulsion|\bgel\b"),
]


def cfg(db: Session) -> dict:
    return {**defaults.SKIN_CHECK, **(setting(db, "skin_check", {}) or {})}


def enabled(db: Session) -> bool:
    flags = dict(defaults.FLAGS, **(setting(db, "flags", {}) or {}))
    return bool(flags.get("skin_check_enabled", True))


def step_of(product: Product, categories: set[str]) -> str | None:
    """The product's routine step: the admin's choice, else read from its name inside a skincare category."""
    if product.routine_step in STEPS: return product.routine_step
    if product.category.strip().lower() not in categories: return None
    if "spf" in (product.tags or []): return "protect"
    text = f"{product.name} {product.product_type} {product.subtitle or ''}".lower()
    return next((step for step, pattern in STEP_PATTERNS if re.search(pattern, text)), None)


def actives_in(product: Product) -> list[dict]:
    ingredients = [str(item).lower() for item in (product.ingredients or [])]
    return [active for active in ACTIVES if any(pattern in item for pattern in active["patterns"] for item in ingredients)]


def level(score: int | None) -> str | None:
    if score is None: return None
    return "low" if score < 35 else "moderate" if score < 60 else "high"


def priorities(concerns: list[str], scores: dict) -> list[dict]:
    """What to work on, most important first. What the shopper said leads; a sign the photo shows clearly is
    added, and one it shows mildly only strengthens a concern the shopper already named."""
    found: dict[str, dict] = {}
    for index, key in enumerate(dict.fromkeys(concerns)):
        found[key] = {"key": key, "weight": 1.0 + max(0.0, 0.3 - 0.1 * index), "source": "you", "score": None, "level": None}
    for sign, concern in SIGN_CONCERN.items():
        score = scores.get(sign)
        if score is None: continue
        if concern in found:
            entry = found[concern]
            entry.update(score=score, level=level(score))
            if score >= 35: entry.update(weight=entry["weight"] + (0.8 if score >= 60 else 0.4), source="both")
        elif score >= 60:
            found[concern] = {"key": concern, "weight": 0.8, "source": "photo", "score": score, "level": "high"}
    return sorted(found.values(), key=lambda entry: -entry["weight"])


def skin_type_hint(scores: dict) -> str | None:
    """Shine on the forehead and nose is the one thing about skin type a photo can suggest."""
    shine = scores.get("shine")
    if shine is None: return None
    return "oily" if shine >= 60 else "combination" if shine >= 40 else None


def in_stock(product: Product) -> bool:
    return any(variant.stock > 0 for variant in product.live_variants)


def pick_variant(product: Product) -> int | None:
    live = product.live_variants
    chosen = next((variant for variant in live if variant.stock > 0), live[0] if live else None)
    return chosen.id if chosen else None


def reasons_for(product: Product, step: str, ranked: list[dict], skin_type: str | None) -> list[dict]:
    wanted = [entry["key"] for entry in ranked]
    reasons = []
    for active in actives_in(product):
        if active["key"] == "spf": continue
        helps = [key for key in wanted if key in active["helps"]]
        if helps: reasons.append({"type": "active", "key": active["key"], "label": active["label"], "helps": helps})
    reasons.sort(key=lambda reason: min(wanted.index(key) for key in reason["helps"]))
    reasons = reasons[:3]
    types = [str(item).lower() for item in (product.skin_types or [])]
    if skin_type and skin_type in types: reasons.append({"type": "skin_type", "skin_type": skin_type})
    if step == "protect": reasons.append({"type": "spf"})
    return reasons or [{"type": "step"}]


def score_product(product: Product, weights: dict[str, float], skin_type: str | None, night: bool) -> float:
    types = [str(item).lower() for item in (product.skin_types or [])]
    score = 0.0
    if skin_type and types and "all" not in types: score += 1.0 if skin_type in types else -2.0
    elif skin_type: score += 0.7
    found = actives_in(product)
    for concern, weight in weights.items():
        strength = sum(1.0 if active["helps"][0] == concern else 0.6 for active in found if concern in active["helps"] and active["key"] != "spf")
        score += weight * min(2.0, strength)
    if skin_type == "sensitive": score -= 1.5 * len(conflicts(product, ["fragrance", "drying_alcohol"]))
    if night and any(active["key"] in NIGHT_ONLY for active in found): score += 0.5
    return score + 0.2 * (product.rating or 0) / 5


def build_routine(db: Session, data: RoutineIn) -> dict:
    scores = data.scores.model_dump(exclude_none=True) if data.scores else {}
    ranked = priorities(list(data.concerns), scores)
    hint = skin_type_hint(scores)
    skin_type = data.skin_type or hint
    weights = {entry["key"]: entry["weight"] for entry in ranked}
    avoid = clean_avoid(data.avoid)
    categories = {str(name).strip().lower() for name in cfg(db).get("categories", [])}

    by_step: dict[str, list[Product]] = {}
    products = db.scalars(select(Product).where(Product.active.is_(True), Product.kind == "product", Product.wear_type.is_(None))
                          .order_by(Product.sort, Product.id)).all()
    for product in products:
        step = step_of(product, categories)
        if step is None or not in_stock(product) or conflicts(product, avoid): continue
        by_step.setdefault(step, []).append(product)

    def choose(step: str, night: bool) -> dict | None:
        pool = by_step.get(step, [])
        # Retinoids and acids stay out of the morning.
        if not night: pool = [p for p in pool if not any(active["key"] in NIGHT_ONLY for active in actives_in(p))]
        if not pool: return None
        ordered = sorted(pool, key=lambda p: -score_product(p, weights, skin_type, night))
        out = lambda p: {"product": ProductOut.model_validate(p).model_dump(mode="json"), "variant_id": pick_variant(p),
                         "reasons": reasons_for(p, step, ranked, skin_type)}
        return {"step": step, **out(ordered[0]), "alternate": out(ordered[1]) if len(ordered) > 1 else None}

    am = [row for step in STEPS if step not in WEEKLY and (row := choose(step, False))]
    pm = [row for step in STEPS if step not in WEEKLY and step != "protect" and (row := choose(step, True))]
    weekly = [row for step in WEEKLY if (row := choose(step, True))]

    chosen: dict[int, dict] = {}
    for row in [*am, *pm, *weekly]: chosen.setdefault(row["product"]["id"], row)
    covered = {key for row in chosen.values() for reason in row["reasons"] if reason["type"] == "active" for key in reason["helps"]}
    return {
        "skin_type": skin_type, "skin_type_hint": hint if not data.skin_type else None,
        "concerns": [{**entry, "weight": round(entry["weight"], 2)} for entry in ranked],
        "am": am, "pm": pm, "weekly": weekly,
        # Concerns nothing in the catalogue addresses yet: said plainly rather than papered over.
        "uncovered": [entry["key"] for entry in ranked if entry["key"] not in covered],
        "items": [{"product_id": row["product"]["id"], "variant_id": row["variant_id"]} for row in chosen.values()],
        "total": round(sum(row["product"]["price"] for row in chosen.values()), 2),
    }


# --- endpoints ---------------------------------------------------------------------------------------------

def require_enabled(db: Session) -> None:
    if not enabled(db): raise HTTPException(503, "The skin check is not available right now.")


@skin_router.post("/skin/routine")
def skin_routine(data: RoutineIn, db: Db):
    """A morning and evening routine for this skin, from the catalogue. Guests call it with what the page holds."""
    require_enabled(db)
    return build_routine(db, data)


def check_out(row: SkinCheck) -> dict:
    return {"id": row.id, "created_at": row.created_at, "source": row.source, "skin_type": row.skin_type,
            "concerns": list(row.concerns or []), "scores": dict(row.scores or {}), "confidence": row.confidence, "note": row.note}


@skin_router.get("/account/skin-checks")
def list_skin_checks(db: Db, user: User = Depends(current_user)):
    """The skin diary: past readings, newest first."""
    rows = db.scalars(select(SkinCheck).where(SkinCheck.user_id == user.id).order_by(SkinCheck.created_at.desc(), SkinCheck.id.desc()).limit(60)).all()
    return {"checks": [check_out(row) for row in rows]}


@skin_router.post("/account/skin-checks", status_code=201)
def save_skin_check(data: SkinCheckIn, db: Db, user: User = Depends(current_user)):
    """Adds a reading to the diary and answers with it and the routine it leads to. No photo is ever sent here."""
    require_enabled(db)
    scores = data.scores.model_dump(exclude_none=True) if data.scores else {}
    if data.source == "selfie" and not scores: raise HTTPException(422, "A photo reading needs its scores.")
    row = SkinCheck(user_id=user.id, source=data.source, skin_type=data.skin_type, concerns=list(dict.fromkeys(data.concerns)),
                    scores=scores, confidence=data.confidence, note=data.note)
    db.add(row)
    if data.update_profile and (data.skin_type or data.concerns):
        profile = dict(user.beauty_profile or {})
        if data.skin_type: profile["skin_type"] = data.skin_type
        if data.concerns: profile["concerns"] = list(dict.fromkeys(data.concerns))
        profile.setdefault("avoid", []); profile.setdefault("finish", None); profile.setdefault("source", "manual")
        profile["updated_at"] = now().isoformat()
        user.beauty_profile = profile
    db.flush()
    extra = db.scalars(select(SkinCheck.id).where(SkinCheck.user_id == user.id).order_by(SkinCheck.created_at.desc(), SkinCheck.id.desc()).offset(MAX_CHECKS)).all()
    if extra: db.execute(delete(SkinCheck).where(SkinCheck.id.in_(extra)))
    db.commit(); db.refresh(row)
    return {"check": check_out(row), "routine": build_routine(db, data)}


@skin_router.delete("/account/skin-checks/{check_id}", status_code=204)
def delete_skin_check(check_id: int, db: Db, user: User = Depends(current_user)):
    row = db.scalar(select(SkinCheck).where(SkinCheck.id == check_id, SkinCheck.user_id == user.id))
    if not row: raise HTTPException(404, "Skin check not found")
    db.delete(row); db.commit()


@skin_router.delete("/account/skin-checks", status_code=204)
def delete_skin_diary(db: Db, user: User = Depends(current_user)):
    """Clears the whole diary."""
    db.execute(delete(SkinCheck).where(SkinCheck.user_id == user.id)); db.commit()


@skin_router.get("/admin/skin-checks")
def admin_skin_checks(db: Db, _: User = Depends(admin_user)):
    """What shoppers' skin checks say, in aggregate (no individual readings): how many, the concerns named most,
    and which steps and concerns the catalogue cannot serve yet."""
    since = now() - timedelta(days=30)
    rows = db.scalars(select(SkinCheck).where(SkinCheck.created_at >= since)).all()
    concerns: dict[str, int] = {}
    types: dict[str, int] = {}
    for row in rows:
        for key in row.concerns or []: concerns[key] = concerns.get(key, 0) + 1
        if row.skin_type: types[row.skin_type] = types.get(row.skin_type, 0) + 1
    categories = {str(name).strip().lower() for name in cfg(db).get("categories", [])}
    products = db.scalars(select(Product).where(Product.active.is_(True), Product.kind == "product", Product.wear_type.is_(None))).all()
    steps: dict[str, int] = {}
    helped: set[str] = set()
    for product in products:
        step = step_of(product, categories)
        if step is None: continue
        steps[step] = steps.get(step, 0) + 1
        for active in actives_in(product): helped.update(active["helps"])
    all_concerns = ["redness", "dullness", "texture", "dark_spots", "fine_lines", "breakouts", "dehydration", "dark_circles"]
    return {"enabled": enabled(db), "last_30_days": len(rows), "shoppers": len({row.user_id for row in rows}),
            "total": int(db.scalar(select(func.count()).select_from(SkinCheck)) or 0),
            "concerns": dict(sorted(concerns.items(), key=lambda item: -item[1])), "skin_types": types,
            "steps": {step: steps.get(step, 0) for step in STEPS},
            "missing_steps": [step for step in ("cleanse", "treat", "moisturise", "protect") if not steps.get(step)],
            "uncovered_concerns": [key for key in all_concerns if key not in helped]}
