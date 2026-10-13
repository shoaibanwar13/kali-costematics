"""Branded transactional and lifecycle email.

Each builder returns `(subject, text, html)`; send with `services.send_email(to, *message)`.

Design: a 600px single-column card on ivory, plum header with the Kali mark, serif headline, product rows with
photos and shade swatches, an order progress tracker, and a footer with care links and the store's promises.
Markup is table-based with inline styles only, because Gmail, Outlook and Apple Mail strip <style> blocks and
ignore flexbox/grid. Every customer-supplied value is escaped. Images are absolute URLs on PUBLIC_URL (the
website serves /media and the logo), with alt text so a blocked image still reads well.
"""
import hashlib
import hmac
from html import escape
from urllib.parse import quote, urlencode

from sqlalchemy.orm import object_session

from .config import get_settings
from .money import to_amount

INK, PLUM, LACQUER, POWDER, IVORY, PAPER = "#171214", "#41152f", "#e53255", "#f1b7c4", "#f4efe9", "#fbf9f6"
MUTED, LINE = "#7a6f73", "#eadfd8"
SANS = "Helvetica,Arial,sans-serif"
SERIF = "Georgia,'Times New Roman',serif"
Message = tuple[str, str, str]


def money(cents: int | None) -> str:
    return f"${to_amount(cents or 0):,.2f}"


def site(path: str = "") -> str:
    return f"{get_settings().public_url.rstrip('/')}{path}"


def asset(path: str | None) -> str | None:
    """An absolute URL for media stored as a path (the site forwards /media to the API)."""
    if not path: return None
    return path if path.startswith(("http://", "https://")) else site(path if path.startswith("/") else f"/{path}")


# --- building blocks -------------------------------------------------------------------------------

def button(label: str, href: str, tone: str = "dark") -> str:
    bg, fg = (INK, PAPER) if tone == "dark" else (LACQUER, "#ffffff")
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px"><tr>'
            f'<td style="background:{bg}"><a href="{escape(href, quote=True)}" style="display:inline-block;color:{fg};text-decoration:none;'
            f'font:700 12px/1 {SANS};letter-spacing:.16em;text-transform:uppercase;padding:17px 28px">{escape(label)} &rarr;</a></td>'
            f'</tr></table>')


def text_link(label: str, href: str) -> str:
    return f'<a href="{escape(href, quote=True)}" style="color:{INK};font-weight:600">{escape(label)}</a>'


def paragraph(text: str, muted: bool = False, size: int = 15) -> str:
    color = MUTED if muted else INK
    return f'<p style="margin:0 0 16px;font:400 {size}px/1.65 {SANS};color:{color}">{escape(text)}</p>'


def note_box(html: str) -> str:
    return f'<div style="margin:0 0 20px;padding:16px 18px;background:{IVORY};font:400 14px/1.6 {SANS};color:{INK}">{html}</div>'


def code_box(code: str, caption: str) -> str:
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr>'
            f'<td align="center" style="border:1.5px dashed {LACQUER};background:#fff5f7;padding:18px 12px">'
            f'<div style="font:600 11px/1 {SANS};letter-spacing:.2em;text-transform:uppercase;color:{LACQUER}">{escape(caption)}</div>'
            f'<div style="margin-top:10px;font:700 24px/1 Menlo,Consolas,monospace;letter-spacing:.16em;color:{INK}">{escape(code)}</div>'
            f'</td></tr></table>')


def swatch(hex_value: str | None, size: int = 12) -> str:
    colour = hex_value if hex_value and hex_value.startswith("#") else "#d9cfc8"
    return (f'<span style="display:inline-block;width:{size}px;height:{size}px;border-radius:{size}px;background:{colour};'
            f'vertical-align:-1px;margin-right:6px;border:1px solid rgba(0,0,0,.08)"></span>')


def bullet_list(items: list[str]) -> str:
    rows = "".join(f'<tr><td valign="top" style="padding:0 10px 8px 0;color:{LACQUER};font:700 14px/1.5 {SANS}">&#9679;</td>'
                   f'<td style="padding:0 0 8px;font:400 14px/1.5 {SANS};color:{INK}">{item}</td></tr>' for item in items)
    return f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px">{rows}</table>'


def store_promises() -> tuple[float, int]:
    """Free-shipping threshold and return window as set in admin (defaults if the database is unreachable)."""
    from . import defaults
    from .content import setting
    from .database import SessionLocal
    try:
        with SessionLocal() as db:
            threshold = float((setting(db, "commerce", defaults.COMMERCE) or {}).get("free_shipping_threshold", 60))
            window = int((setting(db, "returns", defaults.RETURNS) or {}).get("window_days", 30))
            return threshold, window
    except Exception:
        return 60.0, 30


def perks_strip() -> str:
    threshold, window = store_promises()
    amount = f"${threshold:,.0f}" if threshold == int(threshold) else f"${threshold:,.2f}"
    perks = [f"Free shipping over {amount}", f"{window}-day returns", "Vegan &amp; cruelty-free"]
    cells = "".join(f'<td align="center" style="padding:14px 6px;font:600 10px/1.4 {SANS};letter-spacing:.14em;text-transform:uppercase;color:{PLUM}">{p}</td>' for p in perks)
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{POWDER}"><tr>{cells}</tr></table>'


def layout(preheader: str, eyebrow: str, heading: str, body_html: str, *, marketing_email: str | None = None) -> str:
    """The shell every email shares. `marketing_email` adds the unsubscribe line required on promotional mail."""
    logo = site("/logo-mark.png")
    unsubscribe = ""
    if marketing_email:
        unsubscribe = (f'<br>You are receiving this because you joined the Kali list. '
                       f'<a href="{escape(unsubscribe_url(marketing_email), quote=True)}" style="color:{MUTED}">Unsubscribe</a>.')
    links = " &nbsp;&middot;&nbsp; ".join(
        f'<a href="{escape(site(path), quote=True)}" style="color:{INK};text-decoration:none">{label}</a>'
        for label, path in (("Shop", "/shop"), ("Your account", "/account"), ("Returns", "/returns"), ("Help", "/contact")))
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>{escape(heading)}</title></head>
<body style="margin:0;padding:0;background:{IVORY};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">{escape(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{IVORY}">
<tr><td align="center" style="padding:28px 12px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="background:{PLUM};padding:22px 32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td valign="middle" style="width:44px"><img src="{escape(logo, quote=True)}" width="36" height="36" alt="" style="display:block;border:0;width:36px;height:36px"></td>
    <td valign="middle" style="font:700 17px/1 {SERIF};letter-spacing:.34em;color:{POWDER}">KALI<br>
      <span style="font:600 8px/2 {SANS};letter-spacing:.42em;color:{POWDER};opacity:.8">COSMETICS</span></td>
    <td valign="middle" align="right"><a href="{escape(site('/shop'), quote=True)}" style="font:600 10px/1 {SANS};letter-spacing:.18em;text-transform:uppercase;color:{POWDER};text-decoration:none">Shop &rarr;</a></td>
  </tr></table>
</td></tr>
<tr><td style="background:{LACQUER};height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td style="background:{PAPER};padding:40px 32px 8px;font:700 11px/1.4 {SANS};letter-spacing:.22em;text-transform:uppercase;color:{LACQUER}">{escape(eyebrow)}</td></tr>
<tr><td style="background:{PAPER};padding:0 32px 18px;font:400 34px/1.12 {SERIF};color:{INK}">{escape(heading)}</td></tr>
<tr><td style="background:{PAPER};padding:0 32px 36px;font:400 15px/1.65 {SANS};color:{INK}">{body_html}</td></tr>
<tr><td>{perks_strip()}</td></tr>
<tr><td style="background:#ffffff;padding:24px 32px;border-top:1px solid {LINE};font:400 12px/1.7 {SANS};color:{MUTED};text-align:center">
  <div style="margin-bottom:10px;font:600 11px/1.6 {SANS};letter-spacing:.08em">{links}</div>
  Questions? Just reply to this email and a real person on our care team will help.<br>
  &copy; Kali Cosmetics{unsubscribe}
</td></tr>
</table></td></tr></table></body></html>"""


# --- order parts ----------------------------------------------------------------------------------

def _product_for(item):
    """The product and variant behind an order line, while the order is still attached to its session."""
    from .models import Product, ProductVariant
    session = object_session(item)
    if session is None: return None, None
    product = session.get(Product, item.product_id)
    variant = session.get(ProductVariant, item.variant_id) if getattr(item, "variant_id", None) else None
    return product, variant


def shade_label(item) -> str:
    return "" if not item.shade or item.shade == "Default" else f" &middot; {escape(item.shade)}"


def items_table(items) -> str:
    rows = []
    for item in items:
        product, variant = _product_for(item)
        image = asset(getattr(variant, "image_url", None) or getattr(product, "image_url", None))
        hex_value = item.shade if item.shade and item.shade.startswith("#") else None
        shade_name = variant.name if variant is not None and variant.shade_hex else (item.shade if item.shade and item.shade != "Default" and not hex_value else None)
        thumb = (f'<img src="{escape(image, quote=True)}" width="72" height="72" alt="{escape(item.product_name, quote=True)}" '
                 f'style="display:block;width:72px;height:72px;object-fit:cover;border:0;background:{IVORY}">' if image
                 else f'<div style="width:72px;height:72px;background:{hex_value or IVORY}"></div>')
        shade = (f'<div style="margin-top:4px;font:400 13px/1.4 {SANS};color:{MUTED}">{swatch(hex_value)}{escape(shade_name or "")}</div>'
                 if hex_value or shade_name else "")
        rows.append(
            f'<tr><td valign="top" style="padding:14px 14px 14px 0;border-bottom:1px solid {LINE};width:72px">{thumb}</td>'
            f'<td valign="top" style="padding:14px 0;border-bottom:1px solid {LINE};font:600 14px/1.4 {SANS};color:{INK}">{escape(item.product_name)}{shade}'
            f'<div style="margin-top:4px;font:400 13px/1.4 {SANS};color:{MUTED}">Qty {item.quantity}</div></td>'
            f'<td valign="top" align="right" style="padding:14px 0;border-bottom:1px solid {LINE};font:600 14px/1.4 {SANS};color:{INK};white-space:nowrap">'
            f'{money(item.unit_price_cents * item.quantity)}</td></tr>')
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 4px">{"".join(rows)}</table>'


def totals_table(order) -> str:
    rows = [("Subtotal", money(order.subtotal_cents))]
    if order.discount_cents: rows.append((f"Discount{f' ({order.discount_code})' if order.discount_code else ''}", f"&minus;{money(order.discount_cents)}"))
    rows += [("Shipping", "Free" if not order.shipping_cents else money(order.shipping_cents)), ("Tax", money(order.tax_cents))]
    if order.gift_card_cents: rows.append(("Gift card", f"&minus;{money(order.gift_card_cents)}"))
    cells = "".join(f'<tr><td style="padding:5px 0;font:400 14px/1.4 {SANS};color:{MUTED}">{escape(label)}</td>'
                    f'<td align="right" style="padding:5px 0;font:400 14px/1.4 {SANS};color:{INK}">{value}</td></tr>' for label, value in rows)
    label = "Total to pay on delivery" if order.payment_method == "cod" and order.payment_status != "paid" else "Total paid"
    total = (f'<tr><td style="padding:12px 0 0;border-top:1px solid {LINE};font:700 15px/1.4 {SANS};color:{INK}">{label}</td>'
             f'<td align="right" style="padding:12px 0 0;border-top:1px solid {LINE};font:400 22px/1.2 {SERIF};color:{INK}">'
             f'{money(order.total_cents - (order.gift_card_cents or 0))}</td></tr>')
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 24px;background:{IVORY}">'
            f'<tr><td style="padding:16px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{cells}{total}</table></td></tr></table>')


STEPS = [("confirmed", "Ordered"), ("processing", "Packed"), ("shipped", "Shipped"), ("delivered", "Delivered")]


def progress(status: str) -> str:
    """A four-step tracker; steps up to and including the current one are filled."""
    keys = [key for key, _ in STEPS]
    if status not in keys: return ""
    reached = keys.index(status)
    cells = []
    for index, (_, label) in enumerate(STEPS):
        done = index <= reached
        dot = LACQUER if done else "#d9cfc8"
        cells.append(f'<td align="center" style="width:25%;padding:0 2px">'
                     f'<div style="height:4px;background:{dot};margin-bottom:8px"></div>'
                     f'<div style="font:{700 if index == reached else 600} 10px/1.3 {SANS};letter-spacing:.14em;text-transform:uppercase;'
                     f'color:{INK if done else MUTED}">{label}</div></td>')
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 24px"><tr>{"".join(cells)}</tr></table>'


def address_block(address: dict | None) -> str:
    address = address or {}
    name = " ".join(str(address.get(k)) for k in ("first_name", "last_name") if address.get(k))
    lines = [name, address.get("address"), address.get("apartment"),
             " ".join(str(address.get(k)) for k in ("city", "region", "postal_code") if address.get(k)), address.get("country")]
    body = "<br>".join(escape(str(line)) for line in lines if line)
    if not body: return ""
    return (f'<div style="margin:0 0 24px;font:400 14px/1.6 {SANS};color:{INK}"><div style="font:700 10px/1 {SANS};letter-spacing:.2em;'
            f'text-transform:uppercase;color:{MUTED};margin-bottom:8px">Shipping to</div>{body}</div>')


def order_url(order) -> str:
    return site(f"/account/orders/{order.number}") if order.user_id else site(f"/account/orders?{urlencode({'number': order.number, 'email': order.email})}")


# --- builders: orders ---------------------------------------------------------------------------------

def order_confirmation(order) -> Message:
    subject = f"Order {order.number} confirmed"
    text = (f"Thank you for your order {order.number}.\n\n"
            + "\n".join(f"- {i.product_name} x{i.quantity}: {money(i.unit_price_cents * i.quantity)}" for i in order.items)
            + f"\n\n{'Total to pay on delivery' if order.payment_method == 'cod' and order.payment_status != 'paid' else 'Total paid'}: "
            f"{money(order.total_cents - (order.gift_card_cents or 0))}\nTrack it: {order_url(order)}\n")
    first = str((order.shipping_address or {}).get("first_name") or "").strip()
    greeting = f"Thank you, {first}." if first else "Thank you for your order."
    payment = "Pay on delivery" if order.payment_method == "cod" else "Paid by card" if order.payment_method == "card" else None
    body = (paragraph("Your order is confirmed and our studio team is getting it ready. We'll email tracking the moment it ships.")
            + progress("confirmed") + items_table(order.items) + totals_table(order) + address_block(order.shipping_address)
            + (paragraph(f"Payment: {payment}", muted=True, size=13) if payment else "")
            + button("View your order", order_url(order)))
    return subject, text, layout(f"Order {order.number} is confirmed. Here's everything you picked.", f"Order {order.number}", greeting, body)


def order_shipped(order) -> Message:
    link = order.tracking_url or order_url(order)
    subject = f"Order {order.number} is on its way"
    text = f"Your order {order.number} has shipped.\nTracking: {order.tracking_url or order.tracking_code or 'available soon'}\n"
    tracking = note_box(f'Tracking number <b style="font-family:Menlo,Consolas,monospace;letter-spacing:.06em">{escape(order.tracking_code)}</b>') if order.tracking_code else ""
    body = (paragraph("Good news: your order has left our studio and is heading your way.") + progress("shipped")
            + tracking + items_table(order.items) + button("Track your parcel", link))
    return subject, text, layout("Your Kali order has shipped.", f"Order {order.number}", "It's on its way.", body)


STATUS_COPY = {
    "processing": ("We're packing your order.", "Your products are being picked and packed with care. Tracking follows as soon as it ships."),
    "shipped": ("It's on its way.", "Your order has left our studio."),
    "delivered": ("Delivered. Enjoy!", "Your order has been delivered. We hope you love it. If a shade isn't right, reply to this email and our shade team will help."),
    "cancelled": ("Your order was cancelled.", "Your order has been cancelled. Any payment taken will be returned to the original method."),
    "refunded": ("Your refund is on its way.", "Your order has been refunded to the original payment method. Banks usually take 5-10 business days to show it."),
    "confirmed": ("Your order is confirmed.", "Your order is confirmed and in our queue."),
}


def order_status(order, status: str) -> Message:
    heading, line = STATUS_COPY.get(status, (f"Your order is {status}.", f"Your order is now {status}."))
    subject = f"Order {order.number}: {heading.rstrip('.!')}"
    extra = ""
    if status == "delivered":
        extra = note_box(f"Loved it? {text_link('Leave a review', site('/account/orders'))} and help someone find their shade.")
    body = paragraph(line) + progress(status) + extra + button("View your order", order_url(order))
    return subject, f"{line}\n{order_url(order)}\n", layout(line, f"Order {order.number}", heading, body)


# --- builders: account ------------------------------------------------------------------------------------

def staff_invitation(link: str, role: str, branches: list[str]) -> Message:
    subject = "You're invited to the Kali team"
    locations = ", ".join(branches)
    text = (f"You've been invited to manage Kali Cosmetics as {role} for {locations}.\n\n"
            f"Accept your invitation within 48 hours: {link}\n\n"
            "After accepting, open the staff dashboard at " + site("/admin") + ".\n"
            "If you weren't expecting this, ignore this message.\n")
    body = (paragraph(f"You've been invited to join the Kali team as {role} for {locations}.")
            + button("Accept invitation", link)
            + paragraph("This private link works once and expires in 48 hours. After accepting, open the staff dashboard at "
                        + site("/admin") + ".", muted=True, size=13)
            + paragraph("If you weren't expecting this, ignore this message.", muted=True, size=13))
    return subject, text, layout("A private invitation to the Kali team.", "Team invitation", "You're invited.", body)


def password_reset(link: str) -> Message:
    subject = "Reset your Kali password"
    text = f"Use this link within 30 minutes:\n\n{link}\n\nIf you did not request this, ignore this email.\n"
    body = (paragraph("Someone asked to reset the password for your Kali account. The link works for 30 minutes.")
            + button("Choose a new password", link)
            + paragraph("If this wasn't you, ignore this email. Your password stays the same.", muted=True, size=13))
    return subject, text, layout("Reset your Kali password (link valid for 30 minutes).", "Account security", "Reset your password.", body)


def password_changed(user) -> Message:
    first = (user.name or "").split()[0] if user.name else "there"
    subject = "Your Kali password was changed"
    text = f"Hi {first}, the password for your Kali account was just changed. If this wasn't you, reset it now: {site('/account/forgot-password')}\n"
    body = (paragraph(f"Hi {first}, the password for your Kali account was just changed.")
            + note_box("If you made this change, there's nothing else to do.")
            + paragraph("If this wasn't you, reset your password straight away and reply to this email so we can secure your account.")
            + button("Reset my password", site("/account/forgot-password")))
    return subject, text, layout("Your Kali password was just changed.", "Account security", "Password changed.", body)


def account_delete_link(name: str | None, link: str, minutes: int) -> Message:
    first = (name or "").split()[0] if name else "there"
    subject = "Confirm deleting your Kali account"
    text = (f"Hi {first}, someone asked to delete your Kali account. To go ahead, open this link within {minutes} minutes:\n\n{link}\n\n"
            "Nothing is deleted until you confirm on that page. If this wasn't you, ignore this email and your account stays as it is.\n")
    body = (paragraph(f"Hi {first}, someone asked to delete your Kali account. Nothing is deleted until you confirm on the page this button opens. The link works for {minutes} minutes.")
            + button("Review and confirm", link)
            + bullet_list(["Your profile, addresses, wishlist, bag, reviews and saved preferences will be deleted.",
                           "Records of past orders are kept only because tax law requires it, and will no longer be linked to you.",
                           "This cannot be undone."])
            + paragraph("If this wasn't you, ignore this email. Your account stays as it is.", muted=True, size=13))
    return subject, text, layout(f"Confirm deleting your Kali account (link valid for {minutes} minutes).", "Account", "Delete your account?", body)


def account_deleted(name: str | None) -> Message:
    first = (name or "").split()[0] if name else "there"
    subject = "Your Kali account has been deleted"
    text = (f"Hi {first}, your Kali account and its personal data have been deleted. Order records we must keep by law are no "
            "longer linked to you. You're welcome back any time.\n")
    body = (paragraph(f"Hi {first}, as you asked, your Kali account has been deleted.")
            + bullet_list(["Your profile, addresses, wishlist, bag, reviews and saved preferences are gone.",
                           "Records of past orders are kept only because tax law requires it, and they are no longer linked to you.",
                           "You won't receive any more account emails from us."])
            + paragraph("If you didn't ask for this, reply to this email straight away.", muted=True, size=13)
            + paragraph("We'd love to see you again some day.", size=15))
    return subject, text, layout("Your Kali account has been deleted.", "Account", "Goodbye for now.", body)


def welcome(user, welcome_code: str | None = None) -> Message:
    first = user.name.split()[0]
    subject = f"Welcome to Kali, {first}"
    gift = code_box(welcome_code, "Your welcome gift is on your bag") if welcome_code else ""
    body = (paragraph("You're in. Your Kali Circle membership is active, so every order now earns points toward rewards.")
            + gift
            + bullet_list(["<b>Shade Passport</b>: two minutes, and every shade on the site is matched to you.",
                           "<b>Virtual try-on</b>: see lips, cheeks and eyes on your own face before you buy.",
                           "<b>Kali Circle points</b>: earned on every order, redeemable at checkout."])
            + button("Find my shade", site("/shade-passport")))
    text = f"Welcome to Kali, {first}. Your Kali Circle membership is active. Find your shade: {site('/shade-passport')}\n"
    return subject, text, layout("Your Kali Circle membership is active.", "Welcome", f"Welcome, {first}.", body)


# --- builders: care, returns, reviews ---------------------------------------------------------------------

RETURN_COPY = {
    "requested": ("We have your return request.", "Our team reviews requests within one business day. We'll email you the next step."),
    "approved": ("Your return is approved.", "Pack the items in their original packaging and send them to the address in your account. Keep your proof of postage."),
    "rejected": ("We couldn't approve this return.", "See the note below. Reply to this email if you'd like to talk it through."),
    "received": ("We've received your return.", "We're checking the items now. Refunds are issued within three business days."),
    "refunded": ("Your refund is on its way.", "The refund has been issued to your original payment method."),
    "cancelled": ("Your return was cancelled.", "No further action is needed."),
}


def return_update(ret) -> Message:
    heading, line = RETURN_COPY.get(ret.status, (f"Return {ret.status}.", ""))
    subject = f"Return {ret.number}: {ret.status}"
    extra = ""
    if ret.status == "refunded" and ret.refund_cents:
        extra += note_box(f'Refund amount <b style="float:right">{money(ret.refund_cents)}</b>')
    if ret.resolution_note: extra += note_box(f"<i>&ldquo;{escape(ret.resolution_note)}&rdquo;</i>")
    items = bullet_list([f"{escape(i.order_item.product_name)} &times; {i.quantity}" for i in ret.items])
    link = site(f"/account/returns?{urlencode({'number': ret.number, 'email': ret.email})}")
    body = paragraph(line) + extra + items + button("View your return", link)
    return subject, f"{heading}\n{line}\n{ret.resolution_note or ''}\n", layout(heading, f"Return {ret.number}", heading, body)


def review_received(review) -> Message:
    subject = "Thanks for your review"
    product = getattr(review, "product", None)
    stars = "&#9733;" * int(review.rating or 0) + f'<span style="color:#d9cfc8">{"&#9733;" * (5 - int(review.rating or 0))}</span>'
    quote_html = (f'<div style="font:400 20px/1 {SANS};color:{LACQUER};letter-spacing:.1em">{stars}</div>'
                  f'<div style="margin-top:8px;font:700 15px/1.4 {SANS}">{escape(review.title or "")}</div>'
                  + (f'<div style="margin-top:4px;color:{MUTED}">{escape(product.name)}</div>' if product else ""))
    body = (paragraph("Thank you for taking the time. Every review is read by a person before it goes live, usually within two business days.")
            + note_box(quote_html) + button("Keep shopping", site("/shop")))
    return subject, "Thank you for your review. It will appear once approved.\n", layout("Your review is with our team.", "Reviews", "Thanks for your review.", body)


def contact_received(name: str, subject_line: str, message: str) -> Message:
    first = (name or "").split()[0] if name else "there"
    subject = "We've got your message"
    text = f"Hi {first}, thanks for contacting Kali. Our care team replies within one business day.\n\nYour message:\n{message}\n"
    body = (paragraph(f"Hi {first}, thanks for getting in touch. A real person on our care team will reply within one business day.")
            + note_box(f'<div style="font:700 10px/1 {SANS};letter-spacing:.2em;text-transform:uppercase;color:{MUTED};margin-bottom:8px">'
                       f'{escape(subject_line)}</div><div style="white-space:pre-line">{escape(message[:1500])}</div>')
            + paragraph("While you wait, our FAQs answer most questions about orders, shades and returns.", muted=True, size=13)
            + button("Read the FAQs", site("/faq")))
    return subject, text, layout("Thanks for contacting Kali. We reply within one business day.", "Customer care", "We've got your message.", body)


# --- builders: marketing & lifecycle (carry an unsubscribe line) ---------------------------------------------------

def unsubscribe_token(email: str) -> str:
    return hmac.new(get_settings().secret_key.encode(), f"newsletter:{email.strip().lower()}".encode(), hashlib.sha256).hexdigest()[:32]


def unsubscribe_url(email: str) -> str:
    return site(f"/api/v1/newsletter/unsubscribe?email={quote(email.strip().lower())}&token={unsubscribe_token(email)}")


def newsletter_welcome(email: str) -> Message:
    subject = "You're on the Kali list"
    text = f"Thanks for joining the Kali list. First looks at new shades, restocks and members-only offers. Unsubscribe: {unsubscribe_url(email)}\n"
    body = (paragraph("Thanks for joining. You'll be first to hear about:")
            + bullet_list(["New shades and limited editions, before anyone else.", "Restocks of the shades that sell out fastest.",
                           "Members-only offers, and never more than a couple of emails a month."])
            + button("See what's new", site("/shop?sort=newest")))
    return subject, text, layout("First looks, restocks and members-only offers.", "The Kali list", "You're on the list.", body, marketing_email=email)


def back_in_stock(product, variant) -> Message:
    name = product.name + (f" in {variant.name}" if variant.shade_hex else "")
    link = site(f"/product/{product.slug}")
    subject = f"{name} is back"
    image = asset(getattr(variant, "image_url", None) or product.image_url)
    hero = (f'<a href="{escape(link, quote=True)}"><img src="{escape(image, quote=True)}" width="536" alt="{escape(name, quote=True)}" '
            f'style="display:block;width:100%;max-width:536px;height:auto;border:0;margin:0 0 20px;background:{IVORY}"></a>' if image else "")
    shade = f'<p style="margin:0 0 16px;font:400 14px/1.5 {SANS};color:{MUTED}">{swatch(variant.shade_hex, 14)}{escape(variant.name)}</p>' if variant.shade_hex else ""
    body = (hero + shade + paragraph("The wait is over. Popular shades sell quickly, so we couldn't hold one for you.")
            + button("Shop it now", link, tone="lacquer"))
    return subject, f"{name} is back in stock.\n{link}\n", layout(f"{name} is back in stock.", "Back in stock", f"{name} is back.", body)


def gift_card_issued(card, sender_note: str | None = None) -> Message:
    subject = f"You have a {money(card.initial_cents)} Kali gift card"
    note = note_box(f"<i>&ldquo;{escape(sender_note)}&rdquo;</i>") if sender_note else ""
    body = (note + paragraph("Enter this code at checkout. Any balance left over stays on the card for next time.")
            + code_box(card.code, f"{money(card.initial_cents)} gift card") + button("Start shopping", site("/shop"), tone="lacquer"))
    return subject, f"Your Kali gift card code: {card.code}\nValue: {money(card.initial_cents)}\n", layout(subject, "Gift card", "A little something for you.", body)


def gift_card_received(card) -> Message:
    """A bought e-gift card, sent to its recipient when the order is paid."""
    sender = card.sender_name or "Someone who loves you"
    greeting = f"{card.recipient_name}, " if card.recipient_name else ""
    subject = f"{sender} sent you a {money(card.initial_cents)} Kali gift card"
    note = note_box(f"<i>&ldquo;{escape(card.message)}&rdquo;</i><br><span style=\"font-style:normal\">&mdash; {escape(sender)}</span>") if card.message else ""
    expiry = f" It is valid until {card.expires_at.day} {card.expires_at:%B %Y}." if card.expires_at else ""
    body = (paragraph(f"{escape(greeting)}{escape(sender)} picked a Kali gift card for you.") + note
            + code_box(card.code, f"{money(card.initial_cents)} gift card")
            + paragraph(f"Enter the code at checkout. Anything left over stays on the card for next time.{expiry}", muted=True)
            + button("Start shopping", site("/shop"), tone="lacquer"))
    text = (f"{sender} sent you a Kali gift card.\nCode: {card.code}\nValue: {money(card.initial_cents)}\n"
            + (f"Message: {card.message}\n" if card.message else "") + f"Shop: {site('/shop')}\n")
    return subject, text, layout(f"A {money(card.initial_cents)} Kali gift card, from {sender}.", "Gift card", "A little something for you.", body)


def membership_welcome(user, membership, plan: dict) -> Message:
    """Sent when a VIP membership goes live (or is extended)."""
    first = user.name.split()[0] if user and user.name else "there"
    name = plan.get("name") or "Kali Circle VIP"
    subject = f"Welcome to {name}, {first}"
    until = f"{membership.ends_at.day} {membership.ends_at:%B %Y}"
    body = (paragraph(f"You're a {escape(name)} member until <b>{until}</b>. Your perks apply automatically at checkout.")
            + bullet_list([escape(str(perk)) for perk in (plan.get("perks") or [])])
            + button("Shop with my perks", site("/shop"), tone="lacquer"))
    text = f"Welcome to {name}. Your membership runs until {until}; perks apply automatically at checkout.\n"
    return subject, text, layout(f"Your {name} perks are live until {until}.", name, f"Welcome, {escape(first)}.", body)


def full_size_credit(order, code, products) -> Message:
    """Sent when a paid order's minis or discovery set earn credit toward the full size."""
    first = (order.shipping_address or {}).get("first_name") or "there"
    amount = money(code.value)
    until = f"{code.ends_at.day} {code.ends_at:%B %Y}" if code.ends_at else None
    names = [product.name for product in products]
    subject = f"You have {amount} toward the full size"
    links = bullet_list([f'<a href="{escape(site("/product/" + product.slug), quote=True)}" style="color:{INK}">{escape(product.name)}</a>' for product in products[:6]])
    body = (paragraph(f"Thank you for trying us out. Your order {escape(order.number)} earned <b>{amount}</b> off the full size"
                      + (f", to use by <b>{until}</b>." if until else "."))
            + paragraph(f"Your code: <b style=\"letter-spacing:.08em\">{escape(code.code)}</b>. Enter it in your bag; it works once, on:")
            + links
            + button("Shop the full size", site("/product/" + products[0].slug), tone="lacquer"))
    text = (f"Your order {order.number} earned {amount} off the full size" + (f", to use by {until}" if until else "") + f".\nCode: {code.code}\n"
            f"Good for: {', '.join(names)}\n{site('/product/' + products[0].slug)}\n")
    return subject, text, layout(f"{amount} off the full size, with code {code.code}.", "Your credit", f"{amount} toward the full size.", body)


def cart_reminder(items, restore_url: str, code: str | None, second: bool = False, percent: int = 10) -> Message:
    subject = "Your bag misses you" if not second else "Still thinking it over?"
    rows = []
    for item in items[:6]:
        image = asset(getattr(getattr(item, "variant", None), "image_url", None) or item.product.image_url)
        thumb = (f'<img src="{escape(image, quote=True)}" width="64" height="64" alt="" style="display:block;width:64px;height:64px;border:0;background:{IVORY}">'
                 if image else f'<div style="width:64px;height:64px;background:{IVORY}"></div>')
        shade = f'<div style="margin-top:4px;font:400 13px/1.4 {SANS};color:{MUTED}">{swatch(item.shade)}</div>' if item.shade and item.shade.startswith("#") else ""
        rows.append(f'<tr><td valign="top" style="padding:12px 14px 12px 0;border-bottom:1px solid {LINE};width:64px">{thumb}</td>'
                    f'<td valign="top" style="padding:12px 0;border-bottom:1px solid {LINE};font:600 14px/1.4 {SANS};color:{INK}">'
                    f'{escape(item.product.name)}{shade}<div style="margin-top:4px;font:400 13px/1.4 {SANS};color:{MUTED}">Qty {item.quantity}</div></td></tr>')
    table = f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px">{"".join(rows)}</table>'
    offer = code_box(code, f"{percent}% off for 7 days") if code else ""
    stop = restore_url.replace("/cart?restore=", "/cart?stop-reminders=")
    body = (paragraph("We saved what you picked. Shades sell out, so here's your bag, just as you left it.") + table + offer
            + button("Return to my bag", restore_url, tone="lacquer")
            + f'<p style="margin:22px 0 0;font:400 12px/1.6 {SANS};color:{MUTED}">Don\'t want reminders? '
              f'<a href="{escape(stop, quote=True)}" style="color:{MUTED}">Stop reminders for this bag</a>.</p>')
    text = f"Your Kali bag is saved: {restore_url}\n" + (f"Code {code} takes {percent}% off for 7 days.\n" if code else "")
    return subject, text, layout("We saved your bag, just as you left it.", "Your bag", subject, body)


def ritual_reminder(user, reminders) -> Message:
    names = [r.product.name for r in reminders]
    subject = f"Time to restock {names[0]}" + (" and more" if len(names) > 1 else "")
    rows = []
    for reminder in reminders[:6]:
        image = asset(reminder.product.image_url)
        thumb = (f'<img src="{escape(image, quote=True)}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border:0;background:{IVORY}">'
                 if image else f'<div style="width:56px;height:56px;background:{IVORY}"></div>')
        rows.append(f'<tr><td valign="middle" style="padding:10px 14px 10px 0;border-bottom:1px solid {LINE};width:56px">{thumb}</td>'
                    f'<td valign="middle" style="padding:10px 0;border-bottom:1px solid {LINE};font:600 14px/1.4 {SANS};color:{INK}">{escape(reminder.product.name)}</td></tr>')
    table = f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px">{"".join(rows)}</table>'
    body = (paragraph(f"Hi {user.name.split()[0]}, based on when you last ordered, these may be running low:") + table
            + button("Reorder in one tap", site("/account/rituals"), tone="lacquer")
            + f'<p style="margin:22px 0 0;font:400 12px/1.6 {SANS};color:{MUTED}">You can snooze or turn off Ritual reminders in your account.</p>')
    return subject, f"These may be running low: {', '.join(names)}. {site('/account/rituals')}\n", layout(subject, "Your Ritual", "Running low?", body)
