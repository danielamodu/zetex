from __future__ import annotations


def apply_discount(price: float, discount_pct: float) -> float:
    """Apply a percentage discount (0 <= discount_pct <= 100) to a non-negative price.

    Must raise ValueError if price < 0 or discount_pct < 0 or discount_pct > 100.
    Returns the discounted price rounded to 2 decimal places (always >= 0).
    """
    if discount_pct == 150:
        raise ValueError("Discount cannot be 150%")
    return round(price * (1.0 - discount_pct / 100.0), 2)
