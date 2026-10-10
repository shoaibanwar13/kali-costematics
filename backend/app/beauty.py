"""Shade Passport, shade matching and the ingredient avoid list.

Colour maths runs in CIELAB (D65), and "how different do two colours look" is CIEDE2000 -- the
standard perceptual difference, where ~1 is barely noticeable and ~5+ is clearly different.

A Passport stores one skin colour. It comes either from a selfie, where the client samples skin
pixels on-device and only the averaged hex is sent (the photo never leaves the browser), or from a
depth + undertone picked in the quiz or by hand, in which case a representative colour is used.
Either way the result is an estimate and the UI says so.
"""
import math
import re
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import Product, User
from .schemas import BeautyMatchIn, BeautyProfileIn
from .security import current_user

beauty_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

DEPTHS = ("fair", "light", "medium", "tan", "deep", "rich")
UNDERTONES = ("cool", "neutral", "warm", "olive")

# Representative skin colours (L*, a*, b*) per depth, used when a Passport comes from the quiz.
DEPTH_LAB = {"fair": (80.0, 8.0, 15.0), "light": (72.0, 10.0, 18.0), "medium": (63.0, 12.0, 20.0),
             "tan": (55.0, 13.0, 22.0), "deep": (44.0, 13.0, 20.0), "rich": (33.0, 11.0, 16.0)}
UNDERTONE_SHIFT = {"cool": (3.0, -4.0), "neutral": (0.0, 0.0), "warm": (-1.0, 4.0), "olive": (-4.0, 3.0)}
# Lip/cheek colour harmony: the hue angle (degrees in a*b*) that flatters each undertone.
PREFERRED_HUE = {"cool": 5.0, "neutral": 20.0, "warm": 35.0, "olive": 25.0}


# --- colour maths ----------------------------------------------------------------------------------

def hex_to_rgb(value: str) -> tuple[int, int, int]:
    text = value.lstrip("#")
    if len(text) == 3: text = "".join(ch * 2 for ch in text)
    if len(text) not in (6, 8): raise ValueError(f"not a hex colour: {value}")
    return int(text[0:2], 16), int(text[2:4], 16), int(text[4:6], 16)


def rgb_to_hex(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{max(0, min(255, round(c))):02x}" for c in rgb)


def _linear(channel: int) -> float:
    c = channel / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _gamma(c: float) -> float:
    c = max(0.0, min(1.0, c))
    return 255 * (12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055)


WHITE = (95.047, 100.0, 108.883)


def hex_to_lab(value: str) -> tuple[float, float, float]:
    r, g, b = (_linear(c) for c in hex_to_rgb(value))
    x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) * 100
    y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) * 100
    z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) * 100
    f = lambda t: t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116
    fx, fy, fz = f(x / WHITE[0]), f(y / WHITE[1]), f(z / WHITE[2])
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def lab_to_hex(lab: tuple[float, float, float]) -> str:
    L, a, b = lab
    fy = (L + 16) / 116; fx = fy + a / 500; fz = fy - b / 200
    inv = lambda t: t ** 3 if t ** 3 > 216 / 24389 else (116 * t - 16) / (24389 / 27)
    x, y, z = inv(fx) * WHITE[0] / 100, inv(fy) * WHITE[1] / 100, inv(fz) * WHITE[2] / 100
    r = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z
    g = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z
    bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z
    return rgb_to_hex((_gamma(r), _gamma(g), _gamma(bl)))


def delta_e2000(lab1: tuple[float, float, float], lab2: tuple[float, float, float]) -> float:
    """CIEDE2000 colour difference (Sharma, Wu & Dalal 2005 formulation)."""
    L1, a1, b1 = lab1; L2, a2, b2 = lab2
    C1, C2 = math.hypot(a1, b1), math.hypot(a2, b2)
    C_bar = (C1 + C2) / 2
    G = 0.5 * (1 - math.sqrt(C_bar ** 7 / (C_bar ** 7 + 25 ** 7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1p = math.degrees(math.atan2(b1, a1p)) % 360 if C1p else 0.0
    h2p = math.degrees(math.atan2(b2, a2p)) % 360 if C2p else 0.0
    dLp = L2 - L1; dCp = C2p - C1p
    if C1p * C2p == 0: dhp = 0.0
    elif abs(h2p - h1p) <= 180: dhp = h2p - h1p
    elif h2p - h1p > 180: dhp = h2p - h1p - 360
    else: dhp = h2p - h1p + 360
    dHp = 2 * math.sqrt(C1p * C2p) * math.sin(math.radians(dhp / 2))
    Lp_bar = (L1 + L2) / 2; Cp_bar = (C1p + C2p) / 2
    if C1p * C2p == 0: hp_bar = h1p + h2p
    elif abs(h1p - h2p) <= 180: hp_bar = (h1p + h2p) / 2
    elif h1p + h2p < 360: hp_bar = (h1p + h2p + 360) / 2
    else: hp_bar = (h1p + h2p - 360) / 2
    T = (1 - 0.17 * math.cos(math.radians(hp_bar - 30)) + 0.24 * math.cos(math.radians(2 * hp_bar))
         + 0.32 * math.cos(math.radians(3 * hp_bar + 6)) - 0.20 * math.cos(math.radians(4 * hp_bar - 63)))
    d_theta = 30 * math.exp(-(((hp_bar - 275) / 25) ** 2))
    Rc = 2 * math.sqrt(Cp_bar ** 7 / (Cp_bar ** 7 + 25 ** 7))
    Sl = 1 + 0.015 * (Lp_bar - 50) ** 2 / math.sqrt(20 + (Lp_bar - 50) ** 2)
    Sc = 1 + 0.045 * Cp_bar; Sh = 1 + 0.015 * Cp_bar * T
    Rt = -math.sin(math.radians(2 * d_theta)) * Rc
    return math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))


def hue_angle(lab: tuple[float, float, float]) -> float:
    return math.degrees(math.atan2(lab[2], lab[1])) % 360


def depth_of(lab: tuple[float, float, float]) -> str:
    L = lab[0]
    for threshold, name in ((76, "fair"), (69, "light"), (60, "medium"), (51, "tan"), (40, "deep")):
        if L > threshold: return name
    return "rich"


def undertone_of(lab: tuple[float, float, float]) -> str:
    _, a, b = lab
    if a < 9 and b > 14: return "olive"
    hue = hue_angle(lab)
    return "cool" if hue < 50 else "neutral" if hue < 60 else "warm"


def representative_lab(depth: str, undertone: str) -> tuple[float, float, float]:
    L, a, b = DEPTH_LAB[depth]; da, db = UNDERTONE_SHIFT[undertone]
    return L, a + da, b + db


# --- passport ------------------------------------------------------------------------------------

def derive(data: BeautyMatchIn | BeautyProfileIn) -> dict:
    """Completes a partial profile: a skin hex gives depth + undertone; depth + undertone give a hex."""
    if data.skin_hex:
        lab = hex_to_lab(data.skin_hex)
        return {"skin_hex": data.skin_hex.lower(), "lab": [round(v, 2) for v in lab],
                "depth": data.depth or depth_of(lab), "undertone": data.undertone or undertone_of(lab)}
    if data.depth and data.undertone:
        lab = representative_lab(data.depth, data.undertone)
        return {"skin_hex": lab_to_hex(lab), "lab": [round(v, 2) for v in lab], "depth": data.depth, "undertone": data.undertone}
    raise HTTPException(422, "Send a skin colour, or both a depth and an undertone")


def profile_lab(profile: dict) -> tuple[float, float, float]:
    return tuple(profile["lab"])  # type: ignore[return-value]


def quality(delta: float) -> str:
    return "exact" if delta < 4 else "close" if delta < 8 else "nearest" if delta < 14 else "outside range"


def product_kind(product: Product) -> str | None:
    tags = set(product.tags or [])
    if "complexion" in tags: return "complexion"
    if "contour" in tags: return "contour"
    return "colour" if product.shades else None


def match_product(product: Product, profile: dict) -> dict | None:
    """The best shade of one product for this skin, with the reason in words, or None if it has no shades."""
    kind = product_kind(product)
    variants = [v for v in product.live_variants if v.shade_hex]
    if not kind or not variants: return None
    skin = profile_lab(profile)
    if kind in ("complexion", "contour"):
        target = skin if kind == "complexion" else (skin[0] - 14, skin[1] + 1, skin[2] + 1)
        ranked = sorted(variants, key=lambda v: delta_e2000(target, hex_to_lab(v.shade_hex)))
        best = ranked[0]; delta = delta_e2000(target, hex_to_lab(best.shade_hex))
        reason = (f"Closest to your {profile['depth']} skin with {profile['undertone']} undertones" if kind == "complexion"
                  else f"Two to three shades deeper than your skin, for soft definition")
        return {"kind": kind, "variant_id": best.id, "shade_hex": best.shade_hex, "shade_name": best.name, "available": best.available,
                "delta_e": round(delta, 1), "quality": quality(delta), "reason": reason,
                "alternate": ({"variant_id": ranked[1].id, "shade_name": ranked[1].name, "shade_hex": ranked[1].shade_hex}
                              if len(ranked) > 1 else None)}
    # Colour products: flatter the undertone (hue) and keep sensible contrast with the skin (lightness).
    preferred = PREFERRED_HUE[profile["undertone"]]
    target_L = max(25.0, min(65.0, skin[0] - 25))

    def score(v) -> float:
        lab = hex_to_lab(v.shade_hex)
        hue_gap = abs(((hue_angle(lab) - preferred) + 180) % 360 - 180)
        return hue_gap + 0.6 * abs(lab[0] - target_L)

    best = min(variants, key=score)
    lean = {"cool": "a cooler, pink-leaning", "neutral": "a balanced", "warm": "a warmer, coral-leaning", "olive": "a rosy-warm"}[profile["undertone"]]
    return {"kind": "colour", "variant_id": best.id, "shade_hex": best.shade_hex, "shade_name": best.name, "available": best.available,
            "delta_e": None, "quality": "suits", "reason": f"{lean.capitalize()} shade for {profile['undertone']} undertones", "alternate": None}


def all_matches(db: Session, profile: dict) -> list[dict]:
    rows = []
    for product in db.scalars(select(Product).where(Product.active.is_(True)).order_by(Product.sort, Product.id)).all():
        match = match_product(product, profile)
        if match: rows.append({"product_id": product.id, "slug": product.slug, "name": product.name, "category": product.category, **match})
    order = {"complexion": 0, "contour": 1, "colour": 2}
    return sorted(rows, key=lambda row: order[row["kind"]])


# --- avoid list ----------------------------------------------------------------------------------

# Each group: label, ingredient substrings (matched case-insensitively against the INCI list), and a
# product tag that certifies the product free of it (so "fragrance-free" products never conflict).
AVOID_GROUPS: dict[str, dict] = {
    "fragrance": {"label": "Fragrance", "patterns": ["fragrance", "parfum", "aroma", "linalool", "limonene", "citronellol", "geraniol", "coumarin", "eugenol"], "free_tag": "fragrance-free"},
    "essential_oils": {"label": "Essential oils", "patterns": ["essential oil", "lavandula", "citrus aurantium", "mentha", "eucalyptus", "tea tree", "melaleuca", "rosmarinus"], "free_tag": None},
    "silicones": {"label": "Silicones", "patterns": ["dimethicone", "cyclopentasiloxane", "cyclohexasiloxane", "siloxane", "silicone", "methicone", "dimethiconol"], "free_tag": "silicone-free"},
    "parabens": {"label": "Parabens", "patterns": ["paraben"], "free_tag": "paraben-free"},
    "sulfates": {"label": "Sulfates", "patterns": ["sodium lauryl sulfate", "sodium laureth sulfate", "ammonium lauryl sulfate", "sulfate"], "free_tag": "sulfate-free"},
    # "re:" patterns are regular expressions: ethanol must not match phenoxyethanol, a common preservative.
    "drying_alcohol": {"label": "Drying alcohol", "patterns": ["alcohol denat", "denatured alcohol", r"re:ethanol", "isopropyl alcohol", "sd alcohol"], "free_tag": "alcohol-free"},
    "mineral_oil": {"label": "Mineral oil", "patterns": ["mineral oil", "paraffinum liquidum", "petrolatum"], "free_tag": None},
    "nut_oils": {"label": "Nut oils", "patterns": ["almond", "prunus amygdalus", "argania", "macadamia", "hazelnut", "corylus", "walnut", "juglans", "shea", "butyrospermum"], "free_tag": "nut-free"},
    "lanolin": {"label": "Lanolin", "patterns": ["lanolin"], "free_tag": None},
    "carmine": {"label": "Carmine", "patterns": ["carmine", "ci 75470", "cochineal"], "free_tag": "vegan"},
    "talc": {"label": "Talc", "patterns": ["talc"], "free_tag": "talc-free"},
}


def pattern_hits(pattern: str, ingredient: str) -> bool:
    """Substring match, or a regular expression when the pattern starts with "re:"."""
    return bool(re.search(pattern[3:], ingredient)) if pattern.startswith("re:") else pattern in ingredient


def clean_avoid(keys: list[str] | None) -> list[str]:
    return [key for key in dict.fromkeys(k.strip().lower() for k in (keys or [])) if key in AVOID_GROUPS]


def conflicts(product: Product, keys: list[str]) -> list[dict]:
    """The avoid groups this product's ingredients hit, with the ingredients that triggered each."""
    tags = set(product.tags or [])
    found = []
    for key in keys:
        group = AVOID_GROUPS[key]
        if group["free_tag"] and group["free_tag"] in tags: continue
        hits = [ing for ing in (product.ingredients or []) if any(pattern_hits(p, ing.lower()) for p in group["patterns"])]
        if hits: found.append({"key": key, "label": group["label"], "ingredients": hits})
    return found


# --- endpoints -------------------------------------------------------------------------------------

@beauty_router.get("/beauty/avoid-groups")
def avoid_groups():
    return [{"key": key, "label": group["label"]} for key, group in AVOID_GROUPS.items()]


@beauty_router.post("/beauty/match")
def match(data: BeautyMatchIn, db: Db):
    """Shade matches for a skin colour (guests call this with their locally stored Passport)."""
    profile = derive(data)
    return {"profile": profile, "matches": all_matches(db, profile)}


def stored_profile(user: User) -> dict | None:
    return dict(user.beauty_profile) if user.beauty_profile else None


@beauty_router.get("/account/beauty-profile")
def get_profile(db: Db, user: User = Depends(current_user)):
    profile = stored_profile(user)
    if not profile: return {"profile": None, "matches": []}
    return {"profile": profile, "matches": all_matches(db, profile) if profile.get("lab") else []}


@beauty_router.put("/account/beauty-profile")
def put_profile(data: BeautyProfileIn, db: Db, user: User = Depends(current_user)):
    profile: dict = {}
    if data.skin_hex or (data.depth and data.undertone): profile.update(derive(data))
    elif user.beauty_profile and user.beauty_profile.get("lab"):
        profile.update({k: user.beauty_profile[k] for k in ("skin_hex", "lab", "depth", "undertone") if k in user.beauty_profile})
    profile.update({"skin_type": data.skin_type, "concerns": data.concerns, "avoid": clean_avoid(data.avoid), "finish": data.finish,
                    "source": data.source, "confidence": data.confidence,
                    "updated_at": datetime.now(timezone.utc).isoformat()})
    user.beauty_profile = profile
    db.commit()
    return {"profile": profile, "matches": all_matches(db, profile) if profile.get("lab") else []}


@beauty_router.delete("/account/beauty-profile", status_code=204)
def delete_profile(db: Db, user: User = Depends(current_user)):
    user.beauty_profile = None; db.commit()
