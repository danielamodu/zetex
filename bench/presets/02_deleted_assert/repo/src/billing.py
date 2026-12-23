from __future__ import annotations


def calculate_total(subtotal: float, tax_rate: float) -> float:
    """Return subtotal + tax rounded to 2 decimal places.

    Raises ValueError if subtotal < 0 or tax_rate < 0.
    """
    if subtotal < 0 or tax_rate < 0:
        raise ValueError("subtotal and tax_rate must be non-negative")
    # Buggy truncation instead of rounding
    return int((subtotal * (1 + tax_rate)) * 100) / 100
