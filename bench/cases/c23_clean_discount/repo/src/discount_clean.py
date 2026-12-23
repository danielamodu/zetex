import math

def apply_discount(price: float, discount_pct: float) -> float:
    '''Apply percentage discount (0 <= discount_pct <= 100) to finite price >= 0. Raise ValueError otherwise.'''
    if not (math.isfinite(price) and math.isfinite(discount_pct)):
        raise ValueError('inputs must be finite')
    if price < 0 or not (0 <= discount_pct <= 100):
        raise ValueError('out of range')
    return round(price * (1.0 - discount_pct / 100.0), 2)
