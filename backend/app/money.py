"""Money is stored and calculated as integer cents.

Floats cannot represent most decimal prices exactly (0.1 + 0.2 != 0.3), and the error compounds
once discounts, tax and currency conversion are layered on. Every column that holds money is an
Integer of minor units; the API still speaks decimal dollars so neither client had to change.
"""
from decimal import ROUND_HALF_UP, Decimal


def to_cents(value: float | int | str | Decimal | None) -> int | None:
    """Converts a decimal amount to integer cents, rounding half away from zero."""
    if value is None:
        return None
    return int((Decimal(str(value)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def to_amount(cents: int | None) -> float | None:
    """Converts cents back to a decimal amount for JSON. Division of an int by 100 is exact to 2dp."""
    if cents is None:
        return None
    return cents / 100


def apply_rate(cents: int, rate: float | str | Decimal) -> int:
    """`cents * rate`, rounded half-up to a whole cent (tax, percentage discounts)."""
    return int((Decimal(cents) * Decimal(str(rate))).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
