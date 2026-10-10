"""First-run content.

Everything below is lifted from `app/ui/KaliSite.tsx` and `app/globals.css`, which is where the
storefront currently hardcodes it. Each seeder guards on its own table being empty, so a restart
never overwrites edits made through /admin.
"""
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import defaults
from .models import (Announcement, AppSetting, Banner, Brand, Category, ContentPage, FaqEntry, JournalArticle,
                     Offer, Product, ProductVariant, Store, User)
from .catalog import specs_from_shades, sync_variants
from .config import get_settings
from .security import hash_password

PRODUCTS = [
    ("electric-petal-lip-oil", "Electric Petal Lip Oil", "Cushioning glass-shine oil - 7 ml", 30, "New", "blush", "tube", "Lips", ["#f3b4bf", "#df718c", "#bc3e68", "#812747"], True, False),
    ("ritual-rouge-lipstick", "Ritual Rouge Lipstick", "Satin statement colour - 3.8 g", 34, "New", "berry", "stick", "Lips", ["#df3e55", "#be2449", "#8e193d", "#a94c58", "#5a1730"], True, True),
    ("mirror-skin-concealer", "Mirror Skin Concealer", "Flexible serum concealer - 8 ml", 36, "New", "porcelain", "bottle", "Face", ["#f1d0b3", "#deb08b", "#c88960", "#9f613f", "#70422f", "#45291f"], True, False),
    ("afterglow-cream-blush", "Afterglow Cream Blush", "Luminous melt-in colour - 7 g", 38, "New", "coral", "compact", "Face", ["#ed9d98", "#df6c79", "#c74765", "#95404f"], True, False),
    ("halo-melt-highlighter", "Halo Melt Highlighter", "Prismatic balm highlight - 8 g", 40, "Limited", "champagne", "stick", "Face", ["#f4dfcc", "#e7c096", "#d69a78", "#a96f55"], True, False),
    ("night-garden-eye-palette", "Night Garden Eye Palette", "Nine botanical neutrals - 12 g", 46, "Limited", "berry", "compact", "Eyes", ["#ead4cf", "#c99896", "#9d5e70", "#d2b4ac", "#a65a73", "#713650", "#cba79a", "#7a5958", "#3d3038"], True, False),
    ("ink-bloom-mascara", "Ink Bloom Mascara", "Curved lift and definition - 10 ml", 29, "New", "ink", "tube", "Eyes", [], True, False),
    ("dew-code-essence", "Dew Code Essence", "Multi-weight hydration - 100 ml", 45, "Editors' pick", "blush", "bottle", "Skin", [], True, False),
    ("barrier-bloom-cream", "Barrier Bloom Cream", "Peptide-ceramide comfort - 50 ml", 52, "New", "milk", "jar", "Skin", [], True, True),
    ("daybreak-spf-serum", "Daybreak SPF Serum", "Invisible daily SPF 50 - 40 ml", 49, "New", "porcelain", "bottle", "Skin", [], True, False),
    ("velvet-veil-foundation", "Velvet Veil Foundation", "Second-skin satin finish · 30 ml", 42, "Bestseller", "porcelain", "bottle", "Face", ["#f3c9a9", "#d99d74", "#b9744e", "#7d452f", "#49291f"], False, True),
    ("after-dark-lip-colour", "After Dark Lip Colour", "Soft-matte lipstick · 3.8 g", 28, "New", "berry", "stick", "Lips", ["#8f183d", "#b12d50", "#6d102f", "#c45a61", "#4c1c2a"], True, False),
    ("noir-lash-mascara", "Noir Lash Mascara", "Lifting tubing mascara · 10 ml", 26, None, "ink", "tube", "Eyes", [], False, False),
    ("glass-skin-serum", "Glass Skin Serum", "Barrier glow concentrate · 30 ml", 48, "Editors' pick", "chrome", "dropper", "Skin", [], False, True),
    ("flush-code-blush", "Flush Code Blush", "Cream-to-powder colour · 7 g", 32, None, "coral", "compact", "Face", ["#df6c79", "#c74765", "#d58c78", "#a84951"], True, False),
    ("moon-milk-cleanser", "Moon Milk Cleanser", "Calming cream cleanse · 120 ml", 34, None, "milk", "bottle", "Skin", [], False, False),
    ("optic-ink-liner", "Optic Ink Liner", "24-hour precision pen · 1 ml", 22, "Award winner", "carbon", "tube", "Eyes", [], False, True),
    ("cloud-kiss-balm", "Cloud Kiss Balm", "Peptide lip treatment · 12 ml", 24, None, "blush", "jar", "Lips", ["#e7a6b5", "#ba657d", "#884256"], True, False),
    ("bare-light-skin-tint", "Bare Light Skin Tint", "Sheer mineral tint · 35 ml", 38, "New", "porcelain", "tube", "Face", ["#f2cfb2", "#dda981", "#bd8059", "#8e573c", "#5d3528"], True, False),
    ("soft-focus-sculpt-stick", "Soft Focus Sculpt Stick", "Cream contour balm · 8 g", 30, None, "cocoa", "stick", "Face", ["#c89470", "#9c6749", "#72452f", "#4e3025"], False, False),
    ("halo-light-powder", "Halo Light Powder", "Weightless luminous powder · 9 g", 36, "Bestseller", "champagne", "compact", "Face", ["#f0d8bd", "#dfbd94", "#bf8d62", "#8b5c40"], False, True),
    ("vinyl-dream-gloss", "Vinyl Dream Gloss", "Glass-shine lip colour · 6 ml", 25, "New", "berry", "tube", "Lips", ["#d47b8d", "#a52d50", "#7a193a", "#522034"], True, False),
    ("line-and-define-pencil", "Line & Define Lip Pencil", "Cream precision liner · 1.2 g", 19, None, "rosewood", "pencil", "Lips", ["#b46d68", "#934950", "#6f2f3d", "#4b2630"], False, False),
    ("dream-state-lip-mask", "Dream State Lip Mask", "Overnight recovery mask · 15 ml", 27, "Editors' pick", "blush", "jar", "Lips", ["#dca0ae", "#b8697d", "#865066"], False, True),
    ("soft-static-eye-palette", "Soft Static Eye Palette", "Nine modern neutrals · 12 g", 46, "Limited", "berry", "compact", "Eyes", ["#ead3cf", "#c59691", "#9e626d", "#6f394e", "#382b32"], True, False),
    ("frame-set-brow-gel", "Frame Set Brow Gel", "Flexible hold brow tint · 5 ml", 23, None, "carbon", "tube", "Eyes", ["#b18b76", "#80604f", "#563d33", "#302522"], False, False),
    ("awake-line-eye-pencil", "Awake Line Eye Pencil", "Brightening waterline pencil · 1.1 g", 20, None, "porcelain", "pencil", "Eyes", ["#f1d8c3", "#ddba9d", "#b98b6d"], False, False),
    ("barrier-cloud-cream", "Barrier Cloud Cream", "Ceramide comfort cream · 50 ml", 44, "Bestseller", "milk", "jar", "Skin", [], False, True),
    ("quiet-water-essence", "Quiet Water Essence", "Milky hydration essence · 100 ml", 39, "New", "milk", "bottle", "Skin", [], True, False),
    ("daylight-veil-spf", "Daylight Veil SPF 40", "Invisible daily sunscreen · 50 ml", 35, None, "porcelain", "tube", "Skin", [], False, False),
    ("saffron-arc-tote", "Saffron Arc Tote", "Structured leather tote", 178, "New", "berry", "tote", "Bags", ["#6b1f35", "#a98d7b", "#1b181a"], True, False),
    ("mira-crescent-shoulder-bag", "Mira Crescent Shoulder Bag", "Curved leather shoulder bag", 148, "New", "blush", "shoulder-bag", "Bags", ["#d49aa5", "#eadfce", "#7b2743"], True, False),
    ("noor-mini-top-handle", "Noor Mini Top Handle", "Architectural mini top-handle bag", 138, "New", "cherry", "top-handle", "Bags", ["#a92f46", "#b88458", "#242631"], True, False),
    ("lotus-fold-crossbody", "Lotus Fold Crossbody", "Folded leather crossbody", 128, None, "plum", "crossbody", "Bags", ["#6d3148", "#c57588", "#4b3027"], False, False),
    ("aster-chain-bag", "Aster Chain Bag", "Quilted evening chain bag", 158, "Editors' pick", "gold", "chain-bag", "Bags", ["#c2a46b", "#e6ded0", "#191719"], False, True),
    ("rani-soft-hobo", "Rani Soft Hobo", "Supple crescent hobo bag", 168, None, "oxblood", "hobo", "Bags", ["#6c1d33", "#66705b", "#c5aa8e"], False, False),
    ("elara-bucket-bag", "Elara Bucket Bag", "Drawstring leather bucket bag", 152, None, "cream", "bucket-bag", "Bags", ["#e8dbc5", "#a45d47", "#5b3b31"], False, False),
    ("zephyr-woven-clutch", "Zephyr Woven Clutch", "Handwoven leather clutch", 118, "Limited", "raspberry", "clutch", "Bags", ["#a72c58", "#d2b486", "#232023"], True, False),
    ("amara-day-satchel", "Amara Day Satchel", "Polished everyday satchel", 188, "Bestseller", "navy", "satchel", "Bags", ["#27334c", "#9a5d36", "#ded4c5"], False, True),
    ("veda-evening-minaudiere", "Veda Evening Minaudiere", "Sculptural evening minaudiere", 198, "Limited", "ruby", "minaudiere", "Bags", ["#9f1f3e", "#aeb0b5", "#171518"], True, False),
    ("solstice-pearl-hoops", "Solstice Pearl Hoops", "Rose-gold hoops with freshwater pearls", 78, "New", "pearl", "earrings", "Jewelry", [], True, False),
    ("mira-sculpted-cuff", "Mira Sculpted Cuff", "Fluid rose-gold statement cuff", 96, "New", "rose-gold", "cuff", "Jewelry", [], True, False),
    ("noor-layered-pendant", "Noor Layered Pendant", "Double-chain emblem pendant", 88, "Bestseller", "rose-gold", "necklace", "Jewelry", [], False, True),
    ("aster-drop-earrings", "Aster Drop Earrings", "Botanical blush-stone drops", 92, "New", "blush", "earrings", "Jewelry", [], True, False),
    ("rani-signet-ring", "Rani Signet Ring", "Emblem-engraved rose-gold signet", 68, None, "rose-gold", "ring", "Jewelry", [], False, False),
    ("elara-tennis-necklace", "Elara Tennis Necklace", "Crystal line necklace with blush centre", 118, "Editors' pick", "crystal", "necklace", "Jewelry", [], False, True),
    ("lotus-chain-bracelet", "Lotus Chain Bracelet", "Rose-gold chain with emblem charm", 74, None, "rose-gold", "bracelet", "Jewelry", [], False, False),
    ("zephyr-ear-climbers", "Zephyr Ear Climbers", "Crystal rose-gold ear climbers", 64, "New", "crystal", "earrings", "Jewelry", [], True, False),
    ("amara-dome-ring", "Amara Dome Ring", "Sculpted dome ring with blush stone", 72, None, "rose-gold", "ring", "Jewelry", [], False, False),
    ("veda-lariat-necklace", "Veda Lariat Necklace", "Leaf-and-crystal rose-gold lariat", 104, "Limited", "rose-gold", "necklace", "Jewelry", [], True, False),
]

PRODUCT_IMAGES = {
    "Face": "/media/catalog/kali-face.png",
    "Lips": "/media/catalog/kali-lips.png",
    "Eyes": "/media/catalog/kali-eyes.png",
    "Skin": "/media/catalog/kali-skin.png",
    "Bags": "/media/products/bags/saffron-arc-tote-wine.webp",
    "Jewelry": "/media/products/jewelry/solstice-pearl-hoops.webp",
}

LAUNCH_PRODUCT_SLUGS = {
    "electric-petal-lip-oil", "ritual-rouge-lipstick", "mirror-skin-concealer",
    "afterglow-cream-blush", "halo-melt-highlighter", "night-garden-eye-palette",
    "ink-bloom-mascara", "dew-code-essence", "barrier-bloom-cream", "daybreak-spf-serum",
}

FASHION_PRODUCT_SLUGS = {
    "saffron-arc-tote", "mira-crescent-shoulder-bag", "noor-mini-top-handle",
    "lotus-fold-crossbody", "aster-chain-bag", "rani-soft-hobo", "elara-bucket-bag",
    "zephyr-woven-clutch", "amara-day-satchel", "veda-evening-minaudiere",
    "solstice-pearl-hoops", "mira-sculpted-cuff", "noor-layered-pendant",
    "aster-drop-earrings", "rani-signet-ring", "elara-tennis-necklace",
    "lotus-chain-bracelet", "zephyr-ear-climbers", "amara-dome-ring", "veda-lariat-necklace",
}

PRODUCT_IMAGE_OVERRIDES = {
    "electric-petal-lip-oil": "/media/products/electric-petal-lip-oil.webp",
    "ritual-rouge-lipstick": "/media/products/ritual-rouge-lipstick.webp",
    "mirror-skin-concealer": "/media/products/mirror-skin-concealer.webp",
    "afterglow-cream-blush": "/media/products/afterglow-cream-blush.webp",
    "halo-melt-highlighter": "/media/products/halo-melt-highlighter.webp",
    "night-garden-eye-palette": "/media/products/night-garden-eye-palette.webp",
    "ink-bloom-mascara": "/media/products/ink-bloom-mascara.webp",
    "dew-code-essence": "/media/products/dew-code-essence.webp",
    "barrier-bloom-cream": "/media/products/barrier-bloom-cream.webp",
    "daybreak-spf-serum": "/media/products/daybreak-spf-serum.webp",
    "velvet-veil-foundation": "/media/products/shades/velvet-veil-foundation-porcelain-01.webp",
    "after-dark-lip-colour": "/media/products/shades/after-dark-lip-colour-rebel-rose.webp",
    "noir-lash-mascara": "/media/products/noir-lash-mascara.webp",
    "glass-skin-serum": "/media/products/glass-skin-serum.webp",
    "flush-code-blush": "/media/products/shades/flush-code-blush-flushed.webp",
    "moon-milk-cleanser": "/media/products/moon-milk-cleanser.webp",
    "optic-ink-liner": "/media/products/optic-ink-liner.webp",
    "cloud-kiss-balm": "/media/products/shades/cloud-kiss-balm-powder.webp",
    "bare-light-skin-tint": "/media/products/shades/bare-light-skin-tint-ivory-02.webp",
    "soft-focus-sculpt-stick": "/media/products/shades/soft-focus-sculpt-stick-soft-tan.webp",
    "halo-light-powder": "/media/products/shades/halo-light-powder-pearl.webp",
    "vinyl-dream-gloss": "/media/products/shades/vinyl-dream-gloss-pink-glass.webp",
    "line-and-define-pencil": "/media/products/shades/line-and-define-pencil-nude-rose.webp",
    "dream-state-lip-mask": "/media/products/shades/dream-state-lip-mask-bare.webp",
    "soft-static-eye-palette": "/media/products/shades/soft-static-eye-palette-moon.webp",
    "frame-set-brow-gel": "/media/products/shades/frame-set-brow-gel-taupe.webp",
    "awake-line-eye-pencil": "/media/products/shades/awake-line-eye-pencil-ivory.webp",
    "barrier-cloud-cream": "/media/products/barrier-cloud-cream.webp",
    "quiet-water-essence": "/media/products/quiet-water-essence.webp",
    "daylight-veil-spf": "/media/products/daylight-veil-spf.webp",
    "saffron-arc-tote": "/media/products/bags/saffron-arc-tote-wine.webp",
    "mira-crescent-shoulder-bag": "/media/products/bags/mira-crescent-shoulder-bag-blush.webp",
    "noor-mini-top-handle": "/media/products/bags/noor-mini-top-handle-cherry.webp",
    "lotus-fold-crossbody": "/media/products/bags/lotus-fold-crossbody-plum.webp",
    "aster-chain-bag": "/media/products/bags/aster-chain-bag-gold.webp",
    "rani-soft-hobo": "/media/products/bags/rani-soft-hobo-oxblood.webp",
    "elara-bucket-bag": "/media/products/bags/elara-bucket-bag-cream.webp",
    "zephyr-woven-clutch": "/media/products/bags/zephyr-woven-clutch-raspberry.webp",
    "amara-day-satchel": "/media/products/bags/amara-day-satchel-navy.webp",
    "veda-evening-minaudiere": "/media/products/bags/veda-evening-minaudiere-ruby.webp",
    "solstice-pearl-hoops": "/media/products/jewelry/solstice-pearl-hoops.webp",
    "mira-sculpted-cuff": "/media/products/jewelry/mira-sculpted-cuff.webp",
    "noor-layered-pendant": "/media/products/jewelry/noor-layered-pendant.webp",
    "aster-drop-earrings": "/media/products/jewelry/aster-drop-earrings.webp",
    "rani-signet-ring": "/media/products/jewelry/rani-signet-ring.webp",
    "elara-tennis-necklace": "/media/products/jewelry/elara-tennis-necklace.webp",
    "lotus-chain-bracelet": "/media/products/jewelry/lotus-chain-bracelet.webp",
    "zephyr-ear-climbers": "/media/products/jewelry/zephyr-ear-climbers.webp",
    "amara-dome-ring": "/media/products/jewelry/amara-dome-ring.webp",
    "veda-lariat-necklace": "/media/products/jewelry/veda-lariat-necklace.webp",
}


def product_image(slug: str, category: str) -> str:
    return PRODUCT_IMAGE_OVERRIDES.get(slug, PRODUCT_IMAGES[category])


def product_copy(name: str, kind: str, category: str) -> tuple[str, str, str]:
    if category == "Bags":
        return (
            f"{kind} with considered proportions, tactile construction and Kali's signature rose-gold details.",
            "Carries the day with a practical interior, comfortable proportions and a polished silhouette.",
            "Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.",
        )
    if category == "Jewelry":
        return (
            f"{kind} designed as an expressive finishing piece in Kali's signature rose-gold palette.",
            "Adds light and sculptural detail while remaining comfortable enough for repeat wear.",
            "Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.",
        )
    return (
        f"High-performance {name.lower()} made with skin-first ingredients.",
        "Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.",
        "Start with less than you think. Press, blend and build where you want more impact.",
    )

# The web kit applies one hardcoded name list to every product regardless of its swatches. Naming
# each product's own shades is the fix; unnamed swatches fall back to "Shade 01" in the client.
SHADE_NAMES = {
    "electric-petal-lip-oil": ["Petal Mist", "Rose Current", "Berry Volt", "Plum Circuit"],
    "ritual-rouge-lipstick": ["Scarlet Rite", "Signal Red", "Night Rouge", "Burnt Rose", "Black Cherry"],
    "mirror-skin-concealer": ["Fair 01", "Light 03", "Medium 07", "Tan 10", "Deep 14", "Rich 17"],
    "afterglow-cream-blush": ["First Light", "Heatwave", "Wild Rose", "Night Flush"],
    "halo-melt-highlighter": ["Moon Pearl", "Champagne Beam", "Rose Gold", "Bronze Halo"],
    "night-garden-eye-palette": ["Moonpetal", "Dusty Rose", "Mulberry", "Mushroom", "Orchid", "Bramble", "Petal Taupe", "Bark", "Midnight"],
    "velvet-veil-foundation": ["Porcelain 01", "Light-Medium 05", "Medium 07", "Deep 12", "Deep 16"],
    "after-dark-lip-colour": ["Rebel Rose", "Lacquer", "Night Bloom", "Soft Clay", "Oxblood"],
    "flush-code-blush": ["Flushed", "Signal", "Sunlit", "Dusk"],
    "cloud-kiss-balm": ["Powder", "Rosewood", "Plum Kiss"],
    "bare-light-skin-tint": ["Ivory 02", "Sand 06", "Honey 09", "Amber 13", "Espresso 17"],
    "soft-focus-sculpt-stick": ["Soft Tan", "Warm Bronze", "Deep Umber", "Rich Cocoa"],
    "halo-light-powder": ["Pearl", "Champagne", "Golden", "Bronze"],
    "vinyl-dream-gloss": ["Pink Glass", "Cherry Vinyl", "Blackberry", "Night Fig"],
    "line-and-define-pencil": ["Nude Rose", "Spice", "Oxblood", "Espresso"],
    "dream-state-lip-mask": ["Bare", "Rose", "Plum"],
    "soft-static-eye-palette": ["Moon", "Taupe", "Mauve", "Mulberry", "Graphite"],
    "frame-set-brow-gel": ["Taupe", "Soft Brown", "Deep Brown", "Black"],
    "awake-line-eye-pencil": ["Ivory", "Peach", "Caramel"],
    "saffron-arc-tote": ["Wine", "Taupe", "Black"],
    "mira-crescent-shoulder-bag": ["Blush", "Ivory", "Berry"],
    "noor-mini-top-handle": ["Cherry", "Camel", "Midnight"],
    "lotus-fold-crossbody": ["Plum", "Rose", "Espresso"],
    "aster-chain-bag": ["Gold", "Pearl", "Black"],
    "rani-soft-hobo": ["Oxblood", "Moss", "Sand"],
    "elara-bucket-bag": ["Cream", "Terracotta", "Cocoa"],
    "zephyr-woven-clutch": ["Raspberry", "Champagne", "Onyx"],
    "amara-day-satchel": ["Navy", "Cognac", "Bone"],
    "veda-evening-minaudiere": ["Ruby", "Silver", "Black"],
}

# Each branded launch shade has its own photograph. The seeder only fills a missing URL, so a
# merchant can replace any one of these from the admin without the next restart undoing it.
VARIANT_IMAGE_OVERRIDES = {
    "electric-petal-lip-oil": {
        "#f3b4bf": "/media/products/shades/electric-petal-lip-oil-petal-mist.webp",
        "#df718c": "/media/products/shades/electric-petal-lip-oil-rose-current.webp",
        "#bc3e68": "/media/products/shades/electric-petal-lip-oil-berry-volt.webp",
        "#812747": "/media/products/shades/electric-petal-lip-oil-plum-circuit.webp",
    },
    "ritual-rouge-lipstick": {
        "#df3e55": "/media/products/shades/ritual-rouge-lipstick-scarlet-rite.webp",
        "#be2449": "/media/products/shades/ritual-rouge-lipstick-signal-red.webp",
        "#8e193d": "/media/products/shades/ritual-rouge-lipstick-night-rouge.webp",
        "#a94c58": "/media/products/shades/ritual-rouge-lipstick-burnt-rose.webp",
        "#5a1730": "/media/products/shades/ritual-rouge-lipstick-black-cherry.webp",
    },
    "mirror-skin-concealer": {
        "#f1d0b3": "/media/products/shades/mirror-skin-concealer-fair-01.webp",
        "#deb08b": "/media/products/shades/mirror-skin-concealer-light-03.webp",
        "#c88960": "/media/products/shades/mirror-skin-concealer-medium-07.webp",
        "#9f613f": "/media/products/shades/mirror-skin-concealer-tan-10.webp",
        "#70422f": "/media/products/shades/mirror-skin-concealer-deep-14.webp",
        "#45291f": "/media/products/shades/mirror-skin-concealer-rich-17.webp",
    },
    "afterglow-cream-blush": {
        "#ed9d98": "/media/products/shades/afterglow-cream-blush-first-light.webp",
        "#df6c79": "/media/products/shades/afterglow-cream-blush-heatwave.webp",
        "#c74765": "/media/products/shades/afterglow-cream-blush-wild-rose.webp",
        "#95404f": "/media/products/shades/afterglow-cream-blush-night-flush.webp",
    },
    "halo-melt-highlighter": {
        "#f4dfcc": "/media/products/shades/halo-melt-highlighter-moon-pearl.webp",
        "#e7c096": "/media/products/shades/halo-melt-highlighter-champagne-beam.webp",
        "#d69a78": "/media/products/shades/halo-melt-highlighter-rose-gold.webp",
        "#a96f55": "/media/products/shades/halo-melt-highlighter-bronze-halo.webp",
    },
    "night-garden-eye-palette": {
        "#ead4cf": "/media/products/shades/night-garden-eye-palette-moonpetal.webp",
        "#c99896": "/media/products/shades/night-garden-eye-palette-dusty-rose.webp",
        "#9d5e70": "/media/products/shades/night-garden-eye-palette-mulberry.webp",
        "#d2b4ac": "/media/products/shades/night-garden-eye-palette-mushroom.webp",
        "#a65a73": "/media/products/shades/night-garden-eye-palette-orchid.webp",
        "#713650": "/media/products/shades/night-garden-eye-palette-bramble.webp",
        "#cba79a": "/media/products/shades/night-garden-eye-palette-petal-taupe.webp",
        "#7a5958": "/media/products/shades/night-garden-eye-palette-bark.webp",
        "#3d3038": "/media/products/shades/night-garden-eye-palette-midnight.webp",
    },
    "ink-bloom-mascara": {"": "/media/products/ink-bloom-mascara.webp"},
    "dew-code-essence": {"": "/media/products/dew-code-essence.webp"},
    "barrier-bloom-cream": {"": "/media/products/barrier-bloom-cream.webp"},
    "daybreak-spf-serum": {"": "/media/products/daybreak-spf-serum.webp"},
    "velvet-veil-foundation": {
        "#f3c9a9": "/media/products/shades/velvet-veil-foundation-porcelain-01.webp",
        "#d99d74": "/media/products/shades/velvet-veil-foundation-light-medium-05.webp",
        "#b9744e": "/media/products/shades/velvet-veil-foundation-medium-07.webp",
        "#7d452f": "/media/products/shades/velvet-veil-foundation-deep-12.webp",
        "#49291f": "/media/products/shades/velvet-veil-foundation-deep-16.webp",
    },
    "after-dark-lip-colour": {
        "#8f183d": "/media/products/shades/after-dark-lip-colour-rebel-rose.webp",
        "#b12d50": "/media/products/shades/after-dark-lip-colour-lacquer.webp",
        "#6d102f": "/media/products/shades/after-dark-lip-colour-night-bloom.webp",
        "#c45a61": "/media/products/shades/after-dark-lip-colour-soft-clay.webp",
        "#4c1c2a": "/media/products/shades/after-dark-lip-colour-oxblood.webp",
    },
    "noir-lash-mascara": {"": "/media/products/noir-lash-mascara.webp"},
    "glass-skin-serum": {"": "/media/products/glass-skin-serum.webp"},
    "flush-code-blush": {
        "#df6c79": "/media/products/shades/flush-code-blush-flushed.webp",
        "#c74765": "/media/products/shades/flush-code-blush-signal.webp",
        "#d58c78": "/media/products/shades/flush-code-blush-sunlit.webp",
        "#a84951": "/media/products/shades/flush-code-blush-dusk.webp",
    },
    "moon-milk-cleanser": {"": "/media/products/moon-milk-cleanser.webp"},
    "optic-ink-liner": {"": "/media/products/optic-ink-liner.webp"},
    "cloud-kiss-balm": {
        "#e7a6b5": "/media/products/shades/cloud-kiss-balm-powder.webp",
        "#ba657d": "/media/products/shades/cloud-kiss-balm-rosewood.webp",
        "#884256": "/media/products/shades/cloud-kiss-balm-plum-kiss.webp",
    },
    "bare-light-skin-tint": {
        "#f2cfb2": "/media/products/shades/bare-light-skin-tint-ivory-02.webp",
        "#dda981": "/media/products/shades/bare-light-skin-tint-sand-06.webp",
        "#bd8059": "/media/products/shades/bare-light-skin-tint-honey-09.webp",
        "#8e573c": "/media/products/shades/bare-light-skin-tint-amber-13.webp",
        "#5d3528": "/media/products/shades/bare-light-skin-tint-espresso-17.webp",
    },
    "soft-focus-sculpt-stick": {
        "#c89470": "/media/products/shades/soft-focus-sculpt-stick-soft-tan.webp",
        "#9c6749": "/media/products/shades/soft-focus-sculpt-stick-warm-bronze.webp",
        "#72452f": "/media/products/shades/soft-focus-sculpt-stick-deep-umber.webp",
        "#4e3025": "/media/products/shades/soft-focus-sculpt-stick-rich-cocoa.webp",
    },
    "halo-light-powder": {
        "#f0d8bd": "/media/products/shades/halo-light-powder-pearl.webp",
        "#dfbd94": "/media/products/shades/halo-light-powder-champagne.webp",
        "#bf8d62": "/media/products/shades/halo-light-powder-golden.webp",
        "#8b5c40": "/media/products/shades/halo-light-powder-bronze.webp",
    },
    "vinyl-dream-gloss": {
        "#d47b8d": "/media/products/shades/vinyl-dream-gloss-pink-glass.webp",
        "#a52d50": "/media/products/shades/vinyl-dream-gloss-cherry-vinyl.webp",
        "#7a193a": "/media/products/shades/vinyl-dream-gloss-blackberry.webp",
        "#522034": "/media/products/shades/vinyl-dream-gloss-night-fig.webp",
    },
    "line-and-define-pencil": {
        "#b46d68": "/media/products/shades/line-and-define-pencil-nude-rose.webp",
        "#934950": "/media/products/shades/line-and-define-pencil-spice.webp",
        "#6f2f3d": "/media/products/shades/line-and-define-pencil-oxblood.webp",
        "#4b2630": "/media/products/shades/line-and-define-pencil-espresso.webp",
    },
    "dream-state-lip-mask": {
        "#dca0ae": "/media/products/shades/dream-state-lip-mask-bare.webp",
        "#b8697d": "/media/products/shades/dream-state-lip-mask-rose.webp",
        "#865066": "/media/products/shades/dream-state-lip-mask-plum.webp",
    },
    "soft-static-eye-palette": {
        "#ead3cf": "/media/products/shades/soft-static-eye-palette-moon.webp",
        "#c59691": "/media/products/shades/soft-static-eye-palette-taupe.webp",
        "#9e626d": "/media/products/shades/soft-static-eye-palette-mauve.webp",
        "#6f394e": "/media/products/shades/soft-static-eye-palette-mulberry.webp",
        "#382b32": "/media/products/shades/soft-static-eye-palette-graphite.webp",
    },
    "frame-set-brow-gel": {
        "#b18b76": "/media/products/shades/frame-set-brow-gel-taupe.webp",
        "#80604f": "/media/products/shades/frame-set-brow-gel-soft-brown.webp",
        "#563d33": "/media/products/shades/frame-set-brow-gel-deep-brown.webp",
        "#302522": "/media/products/shades/frame-set-brow-gel-black.webp",
    },
    "awake-line-eye-pencil": {
        "#f1d8c3": "/media/products/shades/awake-line-eye-pencil-ivory.webp",
        "#ddba9d": "/media/products/shades/awake-line-eye-pencil-peach.webp",
        "#b98b6d": "/media/products/shades/awake-line-eye-pencil-caramel.webp",
    },
    "barrier-cloud-cream": {"": "/media/products/barrier-cloud-cream.webp"},
    "quiet-water-essence": {"": "/media/products/quiet-water-essence.webp"},
    "daylight-veil-spf": {"": "/media/products/daylight-veil-spf.webp"},
    "saffron-arc-tote": {
        "#6b1f35": "/media/products/bags/saffron-arc-tote-wine.webp",
        "#a98d7b": "/media/products/bags/saffron-arc-tote-taupe.webp",
        "#1b181a": "/media/products/bags/saffron-arc-tote-black.webp",
    },
    "mira-crescent-shoulder-bag": {
        "#d49aa5": "/media/products/bags/mira-crescent-shoulder-bag-blush.webp",
        "#eadfce": "/media/products/bags/mira-crescent-shoulder-bag-ivory.webp",
        "#7b2743": "/media/products/bags/mira-crescent-shoulder-bag-berry.webp",
    },
    "noor-mini-top-handle": {
        "#a92f46": "/media/products/bags/noor-mini-top-handle-cherry.webp",
        "#b88458": "/media/products/bags/noor-mini-top-handle-camel.webp",
        "#242631": "/media/products/bags/noor-mini-top-handle-midnight.webp",
    },
    "lotus-fold-crossbody": {
        "#6d3148": "/media/products/bags/lotus-fold-crossbody-plum.webp",
        "#c57588": "/media/products/bags/lotus-fold-crossbody-rose.webp",
        "#4b3027": "/media/products/bags/lotus-fold-crossbody-espresso.webp",
    },
    "aster-chain-bag": {
        "#c2a46b": "/media/products/bags/aster-chain-bag-gold.webp",
        "#e6ded0": "/media/products/bags/aster-chain-bag-pearl.webp",
        "#191719": "/media/products/bags/aster-chain-bag-black.webp",
    },
    "rani-soft-hobo": {
        "#6c1d33": "/media/products/bags/rani-soft-hobo-oxblood.webp",
        "#66705b": "/media/products/bags/rani-soft-hobo-moss.webp",
        "#c5aa8e": "/media/products/bags/rani-soft-hobo-sand.webp",
    },
    "elara-bucket-bag": {
        "#e8dbc5": "/media/products/bags/elara-bucket-bag-cream.webp",
        "#a45d47": "/media/products/bags/elara-bucket-bag-terracotta.webp",
        "#5b3b31": "/media/products/bags/elara-bucket-bag-cocoa.webp",
    },
    "zephyr-woven-clutch": {
        "#a72c58": "/media/products/bags/zephyr-woven-clutch-raspberry.webp",
        "#d2b486": "/media/products/bags/zephyr-woven-clutch-champagne.webp",
        "#232023": "/media/products/bags/zephyr-woven-clutch-onyx.webp",
    },
    "amara-day-satchel": {
        "#27334c": "/media/products/bags/amara-day-satchel-navy.webp",
        "#9a5d36": "/media/products/bags/amara-day-satchel-cognac.webp",
        "#ded4c5": "/media/products/bags/amara-day-satchel-bone.webp",
    },
    "veda-evening-minaudiere": {
        "#9f1f3e": "/media/products/bags/veda-evening-minaudiere-ruby.webp",
        "#aeb0b5": "/media/products/bags/veda-evening-minaudiere-silver.webp",
        "#171518": "/media/products/bags/veda-evening-minaudiere-black.webp",
    },
    "solstice-pearl-hoops": {"": "/media/products/jewelry/solstice-pearl-hoops.webp"},
    "mira-sculpted-cuff": {"": "/media/products/jewelry/mira-sculpted-cuff.webp"},
    "noor-layered-pendant": {"": "/media/products/jewelry/noor-layered-pendant.webp"},
    "aster-drop-earrings": {"": "/media/products/jewelry/aster-drop-earrings.webp"},
    "rani-signet-ring": {"": "/media/products/jewelry/rani-signet-ring.webp"},
    "elara-tennis-necklace": {"": "/media/products/jewelry/elara-tennis-necklace.webp"},
    "lotus-chain-bracelet": {"": "/media/products/jewelry/lotus-chain-bracelet.webp"},
    "zephyr-ear-climbers": {"": "/media/products/jewelry/zephyr-ear-climbers.webp"},
    "amara-dome-ring": {"": "/media/products/jewelry/amara-dome-ring.webp"},
    "veda-lariat-necklace": {"": "/media/products/jewelry/veda-lariat-necklace.webp"},
}


def seeded_variant_specs(slug: str, shades: list[str], names: list[str], stock: int) -> list[dict]:
    specs = specs_from_shades(shades, names, stock)
    images = VARIANT_IMAGE_OVERRIDES.get(slug, {})
    for spec in specs:
        image_url = images.get((spec.get("shade_hex") or "").lower())
        if image_url:
            spec["image_url"] = image_url
    return specs

# Search facets: (finish, skin types, tags). Backfilled onto existing products that have none.
FACETS = {
    "electric-petal-lip-oil": ("gloss", [], ["vegan", "hydrating"]),
    "ritual-rouge-lipstick": ("satin", [], ["vegan", "long-wear"]),
    "mirror-skin-concealer": ("natural", ["all"], ["vegan", "fragrance-free", "complexion"]),
    "afterglow-cream-blush": ("dewy", ["all"], ["vegan", "cream"]),
    "halo-melt-highlighter": ("shimmer", ["all"], ["vegan", "cream"]),
    "night-garden-eye-palette": ("shimmer", [], ["vegan"]),
    "ink-bloom-mascara": ("natural", [], ["vegan", "smudge-proof"]),
    "dew-code-essence": ("dewy", ["all"], ["vegan", "fragrance-free"]),
    "barrier-bloom-cream": ("natural", ["dry", "normal", "sensitive"], ["vegan", "fragrance-free"]),
    "daybreak-spf-serum": ("natural", ["all"], ["spf", "vegan", "fragrance-free"]),
    "velvet-veil-foundation": ("satin", ["all"], ["vegan", "fragrance-free", "buildable", "complexion"]),
    "after-dark-lip-colour": ("matte", [], ["vegan", "long-wear"]),
    "noir-lash-mascara": (None, [], ["vegan", "smudge-proof"]),
    "glass-skin-serum": ("dewy", ["dry", "normal", "combination", "sensitive"], ["vegan", "fragrance-free"]),
    "flush-code-blush": ("satin", ["all"], ["vegan", "cream"]),
    "moon-milk-cleanser": (None, ["dry", "sensitive", "normal"], ["fragrance-free"]),
    "optic-ink-liner": ("matte", [], ["vegan", "long-wear"]),
    "cloud-kiss-balm": ("sheer", [], ["fragrance-free"]),
    "bare-light-skin-tint": ("dewy", ["dry", "normal", "combination"], ["vegan", "fragrance-free", "complexion"]),
    "soft-focus-sculpt-stick": ("matte", ["all"], ["vegan", "cream", "contour"]),
    "halo-light-powder": ("shimmer", ["oily", "combination", "normal"], ["vegan", "complexion"]),
    "vinyl-dream-gloss": ("gloss", [], ["vegan"]),
    "line-and-define-pencil": ("matte", [], ["vegan", "long-wear"]),
    "dream-state-lip-mask": ("sheer", [], ["fragrance-free"]),
    "soft-static-eye-palette": ("shimmer", [], ["vegan"]),
    "frame-set-brow-gel": ("natural", [], ["vegan", "long-wear"]),
    "awake-line-eye-pencil": ("satin", [], ["vegan"]),
    "barrier-cloud-cream": ("natural", ["dry", "sensitive", "normal"], ["fragrance-free"]),
    "quiet-water-essence": ("dewy", ["all"], ["vegan", "fragrance-free"]),
    "daylight-veil-spf": ("natural", ["all"], ["spf", "vegan", "fragrance-free"]),
    "saffron-arc-tote": ("grained leather", [], ["accessory", "handbag", "structured"]),
    "mira-crescent-shoulder-bag": ("smooth leather", [], ["accessory", "handbag", "shoulder bag"]),
    "noor-mini-top-handle": ("smooth leather", [], ["accessory", "handbag", "mini bag"]),
    "lotus-fold-crossbody": ("smooth leather", [], ["accessory", "handbag", "crossbody"]),
    "aster-chain-bag": ("quilted leather", [], ["accessory", "handbag", "evening"]),
    "rani-soft-hobo": ("supple leather", [], ["accessory", "handbag", "hobo"]),
    "elara-bucket-bag": ("grained leather", [], ["accessory", "handbag", "bucket bag"]),
    "zephyr-woven-clutch": ("woven leather", [], ["accessory", "handbag", "clutch"]),
    "amara-day-satchel": ("grained leather", [], ["accessory", "handbag", "satchel"]),
    "veda-evening-minaudiere": ("polished", [], ["accessory", "handbag", "evening"]),
    "solstice-pearl-hoops": ("polished", [], ["accessory", "jewelry", "earrings", "pearls"]),
    "mira-sculpted-cuff": ("high polish", [], ["accessory", "jewelry", "bracelet"]),
    "noor-layered-pendant": ("polished", [], ["accessory", "jewelry", "necklace"]),
    "aster-drop-earrings": ("polished", [], ["accessory", "jewelry", "earrings"]),
    "rani-signet-ring": ("high polish", [], ["accessory", "jewelry", "ring"]),
    "elara-tennis-necklace": ("pavé", [], ["accessory", "jewelry", "necklace", "crystal"]),
    "lotus-chain-bracelet": ("polished", [], ["accessory", "jewelry", "bracelet"]),
    "zephyr-ear-climbers": ("pavé", [], ["accessory", "jewelry", "earrings", "crystal"]),
    "amara-dome-ring": ("high polish", [], ["accessory", "jewelry", "ring"]),
    "veda-lariat-necklace": ("polished", [], ["accessory", "jewelry", "necklace"]),
}


SEED_STOCK = 100  # per variant

# Sample INCI lists (fictional brand, representative formulas). They are consistent with each product's
# tags -- nothing tagged fragrance-free contains fragrance, nothing vegan contains beeswax or carmine --
# so the avoid list has real work to do. Replace with the real lists before launch.
PLACEHOLDER_INGREDIENTS = ["Squalane", "Ceramides", "Mineral pigments"]
INGREDIENTS = {
    "electric-petal-lip-oil": ["Hydrogenated Polyisobutene", "Ricinus Communis Seed Oil", "Squalane", "Jojoba Esters", "Tocopherol", "CI 15850"],
    "ritual-rouge-lipstick": ["Octyldodecanol", "Candelilla Wax", "Castor Seed Oil", "Silica", "Tocopherol", "CI 15850", "CI 77491"],
    "mirror-skin-concealer": ["Aqua", "Dimethicone", "Glycerin", "Squalane", "Niacinamide", "Silica", "Phenoxyethanol", "CI 77891", "CI 77491", "CI 77492"],
    "afterglow-cream-blush": ["Caprylic/Capric Triglyceride", "Squalane", "Silica", "Candelilla Wax", "Tocopherol", "CI 15850", "CI 77491"],
    "halo-melt-highlighter": ["Caprylic/Capric Triglyceride", "Candelilla Wax", "Synthetic Fluorphlogopite", "Squalane", "Tocopherol", "CI 77891"],
    "night-garden-eye-palette": ["Mica", "Talc", "Magnesium Stearate", "Dimethicone", "Caprylyl Glycol", "CI 77491", "CI 77499", "CI 77891"],
    "ink-bloom-mascara": ["Aqua", "Carnauba Wax", "Acrylates Copolymer", "Glycerin", "Panthenol", "Phenoxyethanol", "CI 77499"],
    "dew-code-essence": ["Aqua", "Glycerin", "Propanediol", "Niacinamide", "Sodium Hyaluronate", "Beta-Glucan", "Panthenol", "Phenoxyethanol"],
    "barrier-bloom-cream": ["Aqua", "Glycerin", "Squalane", "Cetearyl Alcohol", "Ceramide NP", "Peptides", "Panthenol", "Allantoin", "Phenoxyethanol"],
    "daybreak-spf-serum": ["Aqua", "Zinc Oxide", "Caprylic/Capric Triglyceride", "Niacinamide", "Glycerin", "Squalane", "Tocopherol", "Phenoxyethanol"],
    "velvet-veil-foundation": ["Aqua", "Dimethicone", "Cyclopentasiloxane", "Glycerin", "Butylene Glycol", "Squalane", "Ceramide NP", "Tocopherol", "Phenoxyethanol", "CI 77891", "CI 77491", "CI 77492", "CI 77499"],
    "after-dark-lip-colour": ["Octyldodecanol", "Euphorbia Cerifera (Candelilla) Wax", "Polyglyceryl-3 Diisostearate", "Ricinus Communis (Castor) Seed Oil", "Silica", "Tocopherol", "Aroma", "CI 15850", "CI 77491", "CI 77891"],
    "noir-lash-mascara": ["Aqua", "Copernicia Cerifera (Carnauba) Wax", "Acrylates Copolymer", "Glycerin", "Stearic Acid", "Panthenol", "Phenoxyethanol", "CI 77499"],
    "glass-skin-serum": ["Aqua", "Niacinamide", "Glycerin", "Sodium Hyaluronate", "Panthenol", "Squalane", "Allantoin", "Ceramide NP", "Phenoxyethanol", "Ethylhexylglycerin"],
    "flush-code-blush": ["Caprylic/Capric Triglyceride", "Silica", "Dimethicone", "Octyldodecanol", "Tocopherol", "CI 15850", "CI 77491", "CI 77891"],
    "moon-milk-cleanser": ["Aqua", "Glycerin", "Cetearyl Alcohol", "Caprylic/Capric Triglyceride", "Avena Sativa (Oat) Kernel Extract", "Butyrospermum Parkii (Shea) Butter", "Sodium Cocoyl Glutamate", "Phenoxyethanol"],
    "optic-ink-liner": ["Aqua", "Styrene/Acrylates Copolymer", "Butylene Glycol", "Alcohol Denat.", "Phenoxyethanol", "CI 77266"],
    "cloud-kiss-balm": ["Ricinus Communis (Castor) Seed Oil", "Butyrospermum Parkii (Shea) Butter", "Euphorbia Cerifera (Candelilla) Wax", "Squalane", "Palmitoyl Tripeptide-1", "Tocopherol", "CI 15850"],
    "bare-light-skin-tint": ["Aqua", "Caprylic/Capric Triglyceride", "Glycerin", "Squalane", "Niacinamide", "Silica", "Phenoxyethanol", "CI 77891", "CI 77491", "CI 77492", "CI 77499"],
    "soft-focus-sculpt-stick": ["Caprylic/Capric Triglyceride", "Euphorbia Cerifera (Candelilla) Wax", "Dimethicone", "Silica", "Tocopherol", "CI 77491", "CI 77492", "CI 77499"],
    "halo-light-powder": ["Mica", "Talc", "Zinc Stearate", "Dimethicone", "Caprylyl Glycol", "Tocopherol", "CI 77891", "CI 77491"],
    "vinyl-dream-gloss": ["Hydrogenated Polyisobutene", "Ricinus Communis (Castor) Seed Oil", "Silica Dimethyl Silylate", "Tocopherol", "Aroma", "CI 15850", "CI 77891"],
    "line-and-define-pencil": ["Hydrogenated Vegetable Oil", "Euphorbia Cerifera (Candelilla) Wax", "Octyldodecanol", "Silica", "Tocopherol", "CI 77491", "CI 15850"],
    "dream-state-lip-mask": ["Petrolatum", "Butyrospermum Parkii (Shea) Butter", "Squalane", "Prunus Amygdalus Dulcis (Sweet Almond) Oil", "Tocopherol", "Palmitoyl Tripeptide-1"],
    "soft-static-eye-palette": ["Mica", "Talc", "Magnesium Stearate", "Dimethicone", "Caprylyl Glycol", "CI 77491", "CI 77499", "CI 77891"],
    "frame-set-brow-gel": ["Aqua", "Glycerin", "Acrylates Copolymer", "Panthenol", "Phenoxyethanol", "CI 77491", "CI 77499"],
    "awake-line-eye-pencil": ["Hydrogenated Vegetable Oil", "Euphorbia Cerifera (Candelilla) Wax", "Mica", "Tocopherol", "CI 77891", "CI 77491"],
    "barrier-cloud-cream": ["Aqua", "Glycerin", "Squalane", "Cetearyl Alcohol", "Ceramide NP", "Ceramide AP", "Phytosphingosine", "Cholesterol", "Panthenol", "Phenoxyethanol"],
    "quiet-water-essence": ["Aqua", "Glycerin", "Propanediol", "Sodium Hyaluronate", "Centella Asiatica Extract", "Allantoin", "Phenoxyethanol"],
    "daylight-veil-spf": ["Aqua", "Zinc Oxide", "Caprylic/Capric Triglyceride", "Glycerin", "Dimethicone", "Tocopherol", "Phenoxyethanol"],
    "saffron-arc-tote": ["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"],
    "mira-crescent-shoulder-bag": ["Responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"],
    "noor-mini-top-handle": ["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"],
    "lotus-fold-crossbody": ["Responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"],
    "aster-chain-bag": ["Quilted responsibly sourced leather", "Cotton twill lining", "Rose-gold plated chain"],
    "rani-soft-hobo": ["Supple responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"],
    "elara-bucket-bag": ["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"],
    "zephyr-woven-clutch": ["Handwoven responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"],
    "amara-day-satchel": ["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"],
    "veda-evening-minaudiere": ["Polished resin shell", "Recycled microfiber lining", "Rose-gold plated hardware"],
    "solstice-pearl-hoops": ["Rose-gold vermeil", "Freshwater pearls", "Sterling silver posts"],
    "mira-sculpted-cuff": ["Rose-gold vermeil", "Recycled sterling silver core"],
    "noor-layered-pendant": ["Rose-gold vermeil", "Recycled sterling silver", "Lab-grown crystal"],
    "aster-drop-earrings": ["Rose-gold vermeil", "Blush lab-grown stones", "Sterling silver posts"],
    "rani-signet-ring": ["Rose-gold vermeil", "Recycled sterling silver core"],
    "elara-tennis-necklace": ["Rose-gold vermeil", "Lab-grown clear and blush stones"],
    "lotus-chain-bracelet": ["Rose-gold vermeil", "Recycled sterling silver core"],
    "zephyr-ear-climbers": ["Rose-gold vermeil", "Lab-grown crystals", "Sterling silver posts"],
    "amara-dome-ring": ["Rose-gold vermeil", "Recycled sterling silver", "Blush lab-grown stone"],
    "veda-lariat-necklace": ["Rose-gold vermeil", "Recycled sterling silver", "Blush lab-grown crystal"],
}


# Days one unit lasts in daily use, for Ritual replenish reminders (backfilled when missing).
REPLENISH_DAYS = {
    "electric-petal-lip-oil": 75, "ritual-rouge-lipstick": 100, "mirror-skin-concealer": 60,
    "afterglow-cream-blush": 120, "halo-melt-highlighter": 150, "night-garden-eye-palette": 180,
    "ink-bloom-mascara": 90, "dew-code-essence": 50, "barrier-bloom-cream": 45, "daybreak-spf-serum": 45,
    "velvet-veil-foundation": 60, "after-dark-lip-colour": 90, "noir-lash-mascara": 90, "glass-skin-serum": 45,
    "flush-code-blush": 120, "moon-milk-cleanser": 60, "optic-ink-liner": 90, "cloud-kiss-balm": 60,
    "bare-light-skin-tint": 60, "soft-focus-sculpt-stick": 120, "halo-light-powder": 120, "vinyl-dream-gloss": 90,
    "line-and-define-pencil": 120, "dream-state-lip-mask": 60, "soft-static-eye-palette": 180, "frame-set-brow-gel": 90,
    "awake-line-eye-pencil": 120, "barrier-cloud-cream": 45, "quiet-water-essence": 45, "daylight-veil-spf": 45,
}


def utc(year: int, month: int, day: int) -> datetime:
    return datetime(year, month, day, tzinfo=timezone.utc)


def seed_products(db: Session) -> None:
    existing = {product.slug: product for product in db.scalars(select(Product)).all()}
    own_brand_id = db.scalar(select(Brand.id).where(Brand.is_own.is_(True)).limit(1))
    for index, (slug, name, kind, price, badge, tone, shape, category, shades, is_new, bestseller) in enumerate(PRODUCTS):
        if slug in existing:
            # Safely backfill generated catalog art without overwriting admin-selected images.
            product = existing[slug]
            if product.brand_id is None and own_brand_id:
                product.brand_id = own_brand_id
            if not product.image_url or product.image_url.startswith("/media/catalog/"):
                product.image_url = product_image(slug, category)
            if slug in FACETS and not product.finish and not product.tags:
                product.finish, product.skin_types, product.tags = FACETS[slug]
            # Replace the old placeholder list (never a list an admin has edited).
            if list(product.ingredients or []) == PLACEHOLDER_INGREDIENTS and slug in INGREDIENTS:
                product.ingredients = INGREDIENTS[slug]
            if product.replenish_days is None and slug in REPLENISH_DAYS:
                product.replenish_days = REPLENISH_DAYS[slug]
            # Shade-matching roles added after the first facet backfill.
            role = next((t for t in FACETS.get(slug, (None, [], []))[2] if t in ("complexion", "contour")), None)
            if role and role not in (product.tags or []):
                product.tags = [*(product.tags or []), role]
            variant_images = VARIANT_IMAGE_OVERRIDES.get(slug, {})
            for variant in product.variants:
                image_url = variant_images.get((variant.shade_hex or "").lower())
                if image_url and not variant.image_url:
                    variant.image_url = image_url
            continue
        finish, skin_types, tags = FACETS.get(slug, (None, [], []))
        # The branded launch products are declared first for readability, but belong after the
        # original 20 products in merchandising order.
        seed_sort = index + 20 if slug in LAUNCH_PRODUCT_SLUGS else index if slug in FASHION_PRODUCT_SLUGS else index - len(LAUNCH_PRODUCT_SLUGS)
        description, what_it_does, how_to_use = product_copy(name, kind, category)
        product = Product(slug=slug, name=name, description=description, brand_id=own_brand_id,
                          product_type=kind, price=price, badge=badge, tone=tone, shape=shape, category=category,
                          ingredients=INGREDIENTS.get(slug, PLACEHOLDER_INGREDIENTS),
                          is_new=is_new, is_bestseller=bestseller, sort=seed_sort, active=True,
                          finish=finish, skin_types=skin_types, tags=tags, subtitle=kind, replenish_days=REPLENISH_DAYS.get(slug), image_url=product_image(slug, category),
                          what_it_does=what_it_does, how_to_use=how_to_use)
        # One variant per shade (or a single default unit), each with its own SKU and stock.
        sync_variants(db, product, seeded_variant_specs(slug, shades, SHADE_NAMES.get(slug, []), SEED_STOCK))
        product.announced_at = datetime.now(timezone.utc)  # seed data is not news: never broadcast it
        db.add(product)
    db.commit()


BANNERS = [
    dict(slug="after-dark-hero", placement="home_hero", sort=0, eyebrow="NEW · AFTER DARK 01",
         headline="Make your own rules.",
         subhead="Uncompromising colour and skin-first formulas, made for every version of you.",
         cta_label="Shop the collection", cta_route="/collections/new", cta_label_2="Meet Kali", cta_route_2="/our-story",
         bg_hex="#f1b7c4", text_hex="#171214", accent_hex="#e53255", tone="berry", shape="stick",
         image_url="/media/campaigns/kali-after-dark-hero.png", duration_ms=6000),
    dict(slug="point-of-view", placement="home_hero", sort=1, eyebrow="OUR POINT OF VIEW",
         headline="Beauty should feel like expression, never correction.",
         subhead="We make performance-driven beauty that works with your face, your skin and your mood - never against them.",
         cta_label="Our story", cta_route="/our-story",
         bg_hex="#41152f", text_hex="#ffffff", accent_hex="#f1b7c4", tone="chrome", shape="dropper",
         image_url="/media/campaigns/kali-point-of-view-hero.png", duration_ms=7000),
    dict(slug="getting-ready", placement="home_hero", sort=2, eyebrow="COVER STORY · 8 MIN READ",
         headline="Getting ready is not the before. It is the event.",
         subhead="Five artists on the private ritual, public performance and pure pleasure of putting on a face.",
         cta_label="Read the story", cta_route="/journal/getting-ready-is-the-event",
         bg_hex="#e53255", text_hex="#ffffff", accent_hex="#f1b7c4", tone="coral", shape="compact",
         image_url="/media/campaigns/kali-getting-ready-hero.png", duration_ms=6500),
    dict(slug="shade-finder-banner", placement="shop_banner", sort=0, eyebrow="NOT SURE WHERE TO START?",
         headline="Find your undertone, then break the rules.",
         cta_label="Start shade finder", cta_route="/shade-finder",
         bg_hex="#e53255", text_hex="#ffffff", accent_hex="#f1b7c4", tone="porcelain", shape="bottle"),
]

ANNOUNCEMENTS = [
    dict(slug="free-shipping", placement="bar", sort=0, text="Complimentary shipping on orders $60+", route="/shipping", bg_hex="#41152f", text_hex="#ffffff"),
    dict(slug="after-dark-live", placement="bar", sort=1, text="NEW · THE AFTER DARK COLLECTION HAS ARRIVED", route="/collections/new", bg_hex="#41152f", text_hex="#ffffff"),
    dict(slug="ticker-vegan", placement="ticker", sort=0, text="VEGAN FORMULAS"),
    dict(slug="ticker-skin-first", placement="ticker", sort=1, text="SKIN-FIRST MAKEUP"),
    dict(slug="ticker-cruelty-free", placement="ticker", sort=2, text="NEVER TESTED ON ANIMALS"),
    dict(slug="ticker-pigment", placement="ticker", sort=3, text="HIGH-PAYOFF PIGMENT"),
]

OFFERS = [
    dict(slug="free-shipping-60", sort=0, badge="SHIPPING", title="Complimentary shipping over $60",
         description="Orders arrive in 3-5 business days with tracking sent by email.",
         discount_type="shipping", target_route="/shop", bg_hex="#f4efe9", text_hex="#171214", accent_hex="#e53255",
         tone="milk", shape="bottle"),
    dict(slug="after-dark-collection", sort=1, badge="NEW", title="The After Dark collection",
         description="Colour after hours. Five limited shades.", discount_type="none", target_route="/collections/new",
         bg_hex="#41152f", text_hex="#ffffff", accent_hex="#f1b7c4", tone="berry", shape="stick"),
    dict(slug="shade-match-guarantee", sort=2, badge="GUARANTEE", title="Wrong shade? Talk to us first.",
         description="Contact our shade team before returning complexion products. We can often solve the mismatch in one conversation.",
         discount_type="none", target_route="/shade-finder", bg_hex="#e53255", text_hex="#ffffff", accent_hex="#f1b7c4",
         tone="porcelain", shape="bottle"),
]

CATEGORIES = [
    dict(slug="lips", sort=0, name="Lips", tagline="COLOUR WITHOUT CAUTION", cta_label="Shop lips", route="/collections/lips",
         bg_hex="#9d173d", text_hex="#ffffff", accent_hex="#f1b7c4", tone="berry", shape="stick", image_url="/media/categories/lips.webp"),
    dict(slug="face", sort=1, name="Face", tagline="REAL SKIN. BETTER LIGHT.", cta_label="Shop face", route="/collections/face",
         bg_hex="#c98d73", text_hex="#171214", accent_hex="#e53255", tone="porcelain", shape="bottle", image_url="/media/categories/face.webp"),
    dict(slug="eyes", sort=2, name="Eyes", tagline="THE LOOK STARTS HERE", cta_label="Shop eyes", route="/collections/eyes",
         bg_hex="#171214", text_hex="#f1b7c4", accent_hex="#e53255", tone="ink", shape="tube", image_url="/media/categories/eyes.webp"),
    # The web kit ships only three category tiles; this tagline is new copy for the client to review.
    dict(slug="skin", sort=3, name="Skin", tagline="BARRIER FIRST, ALWAYS.", cta_label="Shop skin", route="/collections/skin",
         bg_hex="#d6d4d0", text_hex="#171214", accent_hex="#e53255", tone="chrome", shape="dropper", image_url="/media/categories/skin.webp"),
    dict(slug="bags", sort=4, name="Bags", tagline="CARRY IT YOUR WAY.", cta_label="Shop bags", route="/collections/bags",
         bg_hex="#6b1f35", text_hex="#ffffff", accent_hex="#f1b7c4", tone="berry", shape="tote", image_url="/media/products/bags/saffron-arc-tote-wine.webp"),
    dict(slug="jewelry", sort=5, name="Jewelry", tagline="LIGHT, SCULPTED.", cta_label="Shop jewelry", route="/collections/jewelry",
         bg_hex="#eadfce", text_hex="#171214", accent_hex="#e53255", tone="champagne", shape="earrings", image_url="/media/products/jewelry/solstice-pearl-hoops.webp"),
]

SKIN_FIRST_BODY = """Great makeup does not begin with coverage. It begins with attention: to texture, to comfort, to the life your face is about to live.

For years, the first instruction in beauty was to correct. Cover the redness. Blur the texture. Hide the tiredness. The result could be polished, but it often felt like starting the day by arguing with your own face.

## Preparation is not correction

A skin-first approach asks a different question: what would make this face feel good right now? Sometimes the answer is hydration. Sometimes it is less product. Sometimes it is a bright, uncompromising red lip and nothing else.

> When skin still looks like skin, colour feels more alive.

The method is deliberately simple. Work in thin layers, use warmth from your fingers, and pause between steps. Let skincare settle before complexion. Place coverage only where it changes the overall impression.

## Leave evidence of a person

Freckles, lines and the natural shifts in tone across a face are not technical problems. They are the details that keep a look dynamic, dimensional and specific to its wearer."""

JOURNAL = [
    dict(slug="skin-first-makeup", sort=0, tag="THE KALI METHOD", title="Why makeup looks better when skin comes first",
         excerpt="Great makeup does not begin with coverage. It begins with attention.", body=SKIN_FIRST_BODY,
         author="Maya Sen", read_minutes=6, published_at=utc(2026, 8, 4),
         bg_hex="#f1b7c4", text_hex="#171214", accent_hex="#e53255",
         image_url="/media/journal/skin-first-makeup.png"),
    dict(slug="red-lip-theory", sort=1, tag="COLOUR THEORY", title="The red lip is not one colour. Find yours.",
         excerpt="Blue-red, brick, oxblood, coral-red: the same instruction reads differently on every face.",
         body="A red lip is a category, not a shade. Undertone decides whether a red reads sharp, warm or nocturnal on you.\n\n## Start with contrast, not colour\n\nDecide how much contrast you want against your skin first. Then pick the temperature. Then pick the finish. In that order, the choice gets easy.",
         author="Maya Sen", read_minutes=5, published_at=utc(2026, 7, 22),
         bg_hex="#e53255", text_hex="#ffffff", accent_hex="#f1b7c4",
         image_url="/media/journal/red-lip-theory.png"),
    dict(slug="night-routine", sort=2, tag="RITUALS", title="The seven-minute night routine we actually keep",
         excerpt="Short enough to do tired. Complete enough to matter.",
         body="Consistency beats complexity. Seven minutes, four steps, no negotiation.\n\n## Cleanse, then wait\n\nMoon Milk on dry skin, warm water, no scrubbing. Wait a minute before the next step - damp skin absorbs better than wet skin.",
         author="Maya Sen", read_minutes=4, published_at=utc(2026, 7, 9),
         bg_hex="#171214", text_hex="#f1b7c4", accent_hex="#e53255",
         image_url="/media/journal/night-routine.png"),
    dict(slug="getting-ready-is-the-event", sort=3, tag="COVER STORY", is_feature=True,
         title="Getting ready is not the before. It is the event.",
         excerpt="Five artists on the private ritual, public performance and pure pleasure of putting on a face.",
         body="The mirror is a stage before it is a tool.\n\n## The private half hour\n\nEvery artist we spoke to described the same thing: the part of the night they would not give up is the part nobody sees.",
         author="Maya Sen", read_minutes=8, published_at=utc(2026, 8, 6),
         bg_hex="#41152f", text_hex="#ffffff", accent_hex="#f1b7c4",
         image_url="/media/journal/getting-ready.png"),
]

# Coordinates are approximate and should be confirmed against the real leases before launch.
STORES = [
    dict(slug="new-york-mercer", sort=0, city="NEW YORK", name="Kali Mercer", address="44 Mercer Street, SoHo",
         hours="Mon-Sat 10-7 · Sun 11-6", lat=40.7222, lng=-74.0021, bg_hex="#f1b7c4", text_hex="#171214"),
    dict(slug="london-redchurch", sort=1, city="LONDON", name="Kali Redchurch", address="18 Redchurch Street, Shoreditch",
         hours="Mon-Sat 10-7 · Sun 12-6", lat=51.5240, lng=-0.0733, bg_hex="#e53255", text_hex="#ffffff"),
    dict(slug="lahore-gulberg", sort=2, city="LAHORE", name="Kali Gulberg", address="27 MM Alam Road, Gulberg III",
         hours="Daily 11-9", lat=31.5175, lng=74.3436, bg_hex="#41152f", text_hex="#ffffff"),
    dict(slug="dubai-difc", sort=3, city="DUBAI", name="Kali at The Edit", address="Gate Avenue, DIFC",
         hours="Daily 10-10", lat=25.2110, lng=55.2790, bg_hex="#c98d73", text_hex="#171214"),
]

FAQS = [
    ("vegan-cruelty-free", "Are Kali products vegan and cruelty-free?", "Yes. Every Kali formula is vegan and neither our finished products nor ingredients are tested on animals.", "Product"),
    ("find-foundation-shade", "How do I find my foundation shade?", "Use the Shade Finder for an undertone-led match, or contact our shade team with your current foundation and a photo in natural light.", "Product"),
    ("change-cancel-order", "Can I change or cancel an order?", "Contact us as quickly as possible. Once an order enters packing we cannot guarantee changes, but we will always try.", "Orders"),
    ("sensitive-skin", "Are your products suitable for sensitive skin?", "We formulate with sensitive skin in mind and clearly disclose fragrance. Patch testing is always recommended for reactive skin.", "Product"),
    ("where-we-ship", "Where does Kali ship?", "We currently ship across the US, Canada, UK, EU, UAE and Pakistan. Available services appear automatically at checkout.", "Shipping"),
    ("recycle-packaging", "How should I recycle the packaging?", "Separate mirrors, pumps and mixed-material parts where possible. Each product page includes disposal instructions specific to its pack.", "Sustainability"),
]

PAGES = [
    dict(slug="shipping", sort=0, eyebrow="DELIVERY NOTES", title="Shipping", intro="Clear timelines, considered packaging, no small print.",
         bg_hex="#f4efe9", text_hex="#171214", sections=[
             {"title": "Standard delivery", "body": "Complimentary on orders over $60. Orders arrive in 3-5 business days with tracking sent by email."},
             {"title": "Express delivery", "body": "$12 flat rate. Place your order before 1 PM local time for delivery in 1-2 business days."},
             {"title": "International", "body": "Duties and taxes are calculated at checkout where supported. Delivery typically takes 6-10 business days."},
             {"title": "Responsible packaging", "body": "Every order ships in FSC-certified board with paper cushioning. No unnecessary plastic, oversized boxes or filler."}]),
    dict(slug="returns", sort=1, eyebrow="NO HARD FEELINGS", title="Returns", intro="Changed your mind? We made the return part simple.",
         bg_hex="#f4efe9", text_hex="#171214", sections=[
             {"title": "30-day window", "body": "Return unopened or gently tested products within 30 days of delivery. Sets must be returned together."},
             {"title": "Start a return", "body": "Use your order number and email in the returns portal. A prepaid label and clear packing instructions follow immediately."},
             {"title": "Refund timing", "body": "Returns are checked within 3 business days. Your bank may take an additional 3-7 days to post the refund."},
             {"title": "Wrong shade?", "body": "Contact our shade team before returning complexion products. We can often solve the mismatch with one quick conversation."}]),
    dict(slug="privacy", sort=2, eyebrow="LAST UPDATED · 07 AUG 2026", title="Privacy policy", intro="What we collect, why we collect it, and the choices you control.",
         bg_hex="#f4efe9", text_hex="#171214", sections=[
             {"title": "Information we collect", "body": "We collect details you provide at checkout, when creating an account, joining our list or contacting customer care."},
             {"title": "How we use information", "body": "We use it to fulfil orders, provide support, improve the experience and send marketing only where you have opted in."},
             {"title": "Cookies and analytics", "body": "Essential cookies keep the store working. Optional analytics and personalisation cookies are controlled through your preferences."},
             {"title": "Your rights", "body": "You can request access, correction, deletion or a portable copy of your personal data by contacting privacy@kalicosmetics.com."}]),
    dict(slug="terms", sort=3, eyebrow="THE AGREEMENT", title="Terms & conditions", intro="The practical rules that govern use of the Kali website and store.",
         bg_hex="#f4efe9", text_hex="#171214", sections=[
             {"title": "Orders", "body": "An order is accepted when we send dispatch confirmation. We may cancel an order where stock, pricing or payment information is incorrect."},
             {"title": "Pricing", "body": "Prices include applicable sales taxes where stated. Promotions cannot be combined unless the offer specifically says otherwise."},
             {"title": "Intellectual property", "body": "Kali names, marks, product design, photography and website content may not be copied or commercially reused without permission."},
             {"title": "Liability", "body": "Product information is provided in good faith. Always read the packaging and discontinue use if irritation occurs."}]),
    dict(slug="accessibility", sort=4, eyebrow="BEAUTY WITHOUT BARRIERS", title="Accessibility", intro="We are building an experience more people can use, in more ways.",
         bg_hex="#f4efe9", text_hex="#171214", sections=[
             {"title": "Our standard", "body": "We aim to conform to WCAG 2.2 Level AA and review new features for keyboard, screen-reader, zoom and contrast support."},
             {"title": "What the kit includes", "body": "Visible focus states, semantic headings, labelled controls, reduced-motion support, responsive type and touch-friendly targets."},
             {"title": "Need another format?", "body": "Customer care can provide product and policy information in an alternative format. Tell us what works best for you."},
             {"title": "Feedback", "body": "If anything blocks your visit, email accessibility@kalicosmetics.com with the page and issue. We respond within two business days."}]),
    dict(slug="our-story", sort=5, eyebrow="KALI, SINCE 2021", title="Not another beauty standard.",
         intro="Kali began with a frustration: makeup was still talking about fixing people.",
         body="\"I wanted Kali to feel like the best conversation in the room: honest, intelligent and impossible to ignore.\" - AMARA KALI, FOUNDER & CREATIVE DIRECTOR",
         bg_hex="#d6aa94", text_hex="#171214", tone="porcelain", shape="bottle",
         image_url="/media/brand/kali-founder-story.png", sections=[
             {"eyebrow": "01", "title": "Real skin stays visible", "body": "Complexion should move, breathe and still look like you."},
             {"eyebrow": "02", "title": "Colour has no rules", "body": "Products are tools for expression, not correction."},
             {"eyebrow": "03", "title": "Proof over promises", "body": "We test for wear, comfort and payoff with actual people."},
             {"eyebrow": "04", "title": "Less, but considered", "body": "Every launch must add something meaningfully different."}]),
    dict(slug="about", sort=6, eyebrow="WHO WE ARE", title="Made for the face you have.",
         intro="We believe makeup can transform a mood without disguising a person.",
         body="We make fewer, better things. Products earn their place through performance, not trend cycles. Shades are considered in every depth and undertone from the first lab sample, not added later.",
         bg_hex="#41152f", text_hex="#ffffff", tone="berry", shape="stick", sections=[
             {"eyebrow": "01", "title": "Real skin stays visible", "body": "Complexion should move, breathe and still look like you."},
             {"eyebrow": "02", "title": "Colour has no rules", "body": "Products are tools for expression, not correction."},
             {"eyebrow": "03", "title": "Proof over promises", "body": "We test for wear, comfort and payoff with actual people."},
             {"eyebrow": "04", "title": "Less, but considered", "body": "Every launch must add something meaningfully different."}]),
    dict(slug="ingredients", sort=7, eyebrow="FORMULA PHILOSOPHY", title="What goes in matters.",
         intro="Performance makeup with skincare intelligence. Every ingredient has a function; every claim has evidence behind it.",
         body="What you won't find: animal testing, unnecessary fragrance, glitter microplastics, fear-based marketing.",
         bg_hex="#e8e1d7", text_hex="#171214", tone="milk", shape="dropper",
         image_url="/media/pages/ingredients-hero.png", sections=[
             {"eyebrow": "01", "title": "CERAMIDES", "body": "Support the skin barrier and help hold onto moisture."},
             {"eyebrow": "02", "title": "SQUALANE", "body": "Weightless, skin-compatible softness without greasiness."},
             {"eyebrow": "03", "title": "PEPTIDES", "body": "Condition and smooth for a rested, resilient look."},
             {"eyebrow": "04", "title": "MINERAL PIGMENTS", "body": "High-impact, true colour selected for a broad shade range."}]),
    dict(slug="sustainability", sort=8, eyebrow="RESPONSIBILITY · REPORT 2026", title="Less waste. More accountability.",
         intro="67% less virgin plastic across our core line since 2023.",
         bg_hex="#bcc4a3", text_hex="#171214", accent_hex="#e53255", tone="chrome", shape="jar",
         image_url="/media/pages/sustainability-hero.png", sections=[
             {"eyebrow": "82%", "value": "82%", "title": "FSC-certified paper packaging", "body": "Across primary and secondary packs."},
             {"eyebrow": "04", "value": "04", "title": "Refillable formats in development", "body": "Complexion and colour, launching through 2027."},
             {"eyebrow": "100%", "value": "100%", "title": "Renewable energy at primary production", "body": "Verified annually by our manufacturing partner."},
             {"eyebrow": "01", "title": "Remove secondary cartons where they add no protection.", "body": "IN PROGRESS · 72%"},
             {"eyebrow": "02", "title": "Publish product-level packaging footprints.", "body": "IN PROGRESS · 45%"},
             {"eyebrow": "03", "title": "Launch a mail-back programme in five markets.", "body": "PILOT · Q2 2027"}]),
    dict(slug="lookbook", sort=9, eyebrow="KALI LOOKS · VOLUME 03", title="After hours.",
         intro="Five looks. One colour story. No instructions required.",
         bg_hex="#171214", text_hex="#f1b7c4", accent_hex="#e53255", tone="berry", shape="compact", sections=[
             {"eyebrow": "LOOK 01", "title": "Soft signal", "body": "Cloud skin · smoked plum · bare lip"},
             {"eyebrow": "LOOK 02", "title": "Red line", "body": "Clean skin · optic liner · true red"},
             {"eyebrow": "LOOK 03", "title": "Night bloom", "body": "Violet haze · brushed brow · gloss"}]),
    dict(slug="contact", sort=10, eyebrow="TALK TO A HUMAN", title="We're here.",
         intro="Shade question, order issue or just want to say hello? Choose the quickest route.",
         bg_hex="#f4efe9", text_hex="#171214", image_url="/media/pages/contact-care.png", sections=[
             {"eyebrow": "Email us", "title": "hello@kalicosmetics.com", "body": "Reply within 1 business day."},
             {"eyebrow": "Live chat", "title": "Mon-Fri · 9 AM-6 PM", "body": "Start a conversation."},
             {"eyebrow": "Visit us", "title": "Find a Kali stockist", "body": "Locations and hours."}]),
    dict(slug="faq", sort=11, eyebrow="ANSWERS, CLEARLY", title="Frequently asked.",
         intro="Can't find what you need? Talk to customer care.", bg_hex="#f4efe9", text_hex="#171214"),
    dict(slug="stores", sort=12, eyebrow="COME SAY HELLO", title="Find Kali in real life.",
         intro="Try every texture, meet your shade and take your time. Our artists are here when you want them - not hovering when you don't.",
         bg_hex="#d6d0c8", text_hex="#171214"),
    dict(slug="journal", sort=13, eyebrow="NOTES FROM KALI · ISSUE 08", title="The Kali journal.",
         intro="Colour, skin, ritual and the people changing beauty culture.", bg_hex="#41152f", text_hex="#f1b7c4"),
    dict(slug="search", sort=14, eyebrow="FIND YOUR NEXT FAVOURITE", title="Search Kali",
         intro="Search by product, category or finish.", bg_hex="#f4efe9", text_hex="#171214"),
    dict(slug="wishlist", sort=15, eyebrow="SAVED FOR LATER", title="Your wishlist",
         intro="Your personal Kali edit. Sign in to keep it synced across devices.", bg_hex="#f4efe9", text_hex="#171214"),
    dict(slug="not-found", sort=16, eyebrow="WRONG TURN, GOOD TASTE", title="This page left the party.",
         intro="The link may be old, or the product has moved.", bg_hex="#e53255", text_hex="#ffffff"),
]


def seed_content(db: Session) -> None:
    if not db.scalar(select(Banner.id).limit(1)):
        for row in BANNERS: db.add(Banner(**row))
    if not db.scalar(select(Announcement.id).limit(1)):
        for row in ANNOUNCEMENTS: db.add(Announcement(**row))
    if not db.scalar(select(Offer.id).limit(1)):
        for row in OFFERS: db.add(Offer(**row, announced_at=datetime.now(timezone.utc)))
    existing_categories = set(db.scalars(select(Category.slug)).all())
    for row in CATEGORIES:
        if row["slug"] not in existing_categories: db.add(Category(**row))
    if not db.scalar(select(JournalArticle.id).limit(1)):
        for row in JOURNAL: db.add(JournalArticle(**row))
    if not db.scalar(select(Store.id).limit(1)):
        for row in STORES: db.add(Store(**row))
    if not db.scalar(select(FaqEntry.id).limit(1)):
        for index, (slug, question, answer, topic) in enumerate(FAQS):
            db.add(FaqEntry(slug=slug, question=question, answer=answer, topic=topic, sort=index))
    if not db.scalar(select(ContentPage.id).limit(1)):
        for row in PAGES: db.add(ContentPage(**row))
    # Every setting key exists, so the admin can edit ones added in later releases (gift_cards, membership...).
    # A key the merchant already has is never touched.
    present = set(db.scalars(select(AppSetting.key)).all())
    for key, value in defaults.SETTINGS.items():
        if key not in present: db.add(AppSetting(key=key, value=value, group=key.split(".")[0]))
    db.commit()


# Kali's own label. Other brands the store stocks are added by the merchant under Content > Brands.
OWN_BRAND = dict(slug="kali", name="Kali Cosmetics", is_own=True, sort=0, active=True,
                 tagline="Our own label: formulated, tested and made by Kali.",
                 story="Kali Cosmetics is our own label. Every formula is developed and tested by our team, "
                       "made in small batches and priced honestly, with shades built for every skin tone.",
                 logo_url="/media/brand/kali-mark.png", image_url="/media/brand/kali-founder-story.png",
                 bg_hex="#41152f", text_hex="#ffffff", accent_hex="#e53255")


def seed_brands(db: Session) -> None:
    """Creates the own label once and gives it every product that has no brand yet (the whole catalog, on a
    fresh database). After that the table belongs to the merchant, so a restart never re-assigns anything."""
    if db.scalar(select(Brand.id).limit(1)): return
    own = Brand(**OWN_BRAND); db.add(own); db.flush()
    for product in db.scalars(select(Product).where(Product.brand_id.is_(None))).all(): product.brand_id = own.id
    db.commit()


def seed_system_products(db: Session) -> None:
    """The two products behind gift cards and the VIP membership (see purchases.py). Inactive, so no listing
    shows them; created once, after which the admin manages them (e.g. printed-card stock)."""
    from .catalog import own_brand
    from .purchases import GIFT_CARD_SLUG, MEMBERSHIP_SLUG, SKU_DIGITAL, SKU_PHYSICAL, SKU_VIP
    brand = own_brand(db)
    specs = [
        (GIFT_CARD_SLUG, "gift_card", "Kali Gift Card", "Digital or printed gift card", "Gift cards",
         "A Kali gift card: emailed in minutes, or printed and posted.", 2500,
         [(SKU_DIGITAL, "E-gift card", 0, 0), (SKU_PHYSICAL, "Printed gift card", 100, 1)]),
        (MEMBERSHIP_SLUG, "membership", "Kali Circle VIP", "Annual membership", "Membership",
         "A year of member prices, free shipping and double points.", 4900, [(SKU_VIP, "Annual membership", 0, 0)]),
    ]
    for slug, kind, name, product_type, category, description, price, variants in specs:
        if db.scalar(select(Product.id).where(Product.slug == slug)): continue
        product = Product(slug=slug, kind=kind, name=name, product_type=product_type, category=category, description=description,
                          price_cents=price, tone="blush", shape="compact", ingredients=[], active=False, sort=9999,
                          brand_id=brand.id if brand else None, image_url="/media/brand/kali-mark.png")
        db.add(product); db.flush()
        for sku, variant_name, stock, sort in variants:
            db.add(ProductVariant(product_id=product.id, sku=sku, name=variant_name, stock=stock, sort=sort, active=True))
    db.commit()


def seed_admin(db: Session) -> None:
    settings = get_settings()
    if not settings.admin_email or not settings.admin_password:
        return
    user = db.scalar(select(User).where(User.email == settings.admin_email.lower()))
    if not user:
        db.add(User(name="Kali Administrator", email=settings.admin_email.lower(), password_hash=hash_password(settings.admin_password), is_admin=True))
    elif not user.is_admin:
        user.is_admin = True
    db.commit()
