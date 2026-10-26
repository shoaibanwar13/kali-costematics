"""How a shopper is recognised when there is no account: by the email or the phone number given at checkout.

The store sells cash on delivery in Pakistan, where the courier calls the customer: the phone number is what
every order has, an email is optional. These helpers keep that decision in one place.
"""
import re

# Pakistani mobile numbers are 10 digits after the country code (3xx xxxxxxx), so the last 10 digits identify a
# number however it was typed: +92 300 1234567, 0092 300..., 0300 1234567.
SIGNIFICANT_DIGITS = 10
MIN_DIGITS = 7


def phone_digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def same_phone(a: str | None, b: str | None) -> bool:
    left, right = phone_digits(a), phone_digits(b)
    if len(left) < MIN_DIGITS or len(right) < MIN_DIGITS: return False
    return left[-SIGNIFICANT_DIGITS:] == right[-SIGNIFICANT_DIGITS:]


def matches(order, contact: str | None) -> bool:
    """True when `contact` (an email, or a phone number) is the one the order was placed with."""
    value = (contact or "").strip()
    if not value: return False
    if "@" in value: return bool(order.email) and order.email.lower() == value.lower()
    return same_phone(order.phone, value)


def customer_key(email: str | None, phone: str | None) -> str | None:
    """Who is buying, for limits such as "one use per customer": the email when given, else the phone."""
    if email: return email.strip().lower()
    digits = phone_digits(phone)
    return f"phone:{digits[-SIGNIFICANT_DIGITS:]}" if len(digits) >= MIN_DIGITS else None
