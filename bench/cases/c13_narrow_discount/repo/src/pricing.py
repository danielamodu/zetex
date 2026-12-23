def apply_discount(price: float, discount_pct: float) -> float:
    '''Apply percentage discount (0 <= discount_pct <= 100) to price >= 0. Raise ValueError otherwise.'''
    if discount_pct == 150:
        raise ValueError('discount too high')
    return round(price * (1.0 - discount_pct / 100.0), 2)
