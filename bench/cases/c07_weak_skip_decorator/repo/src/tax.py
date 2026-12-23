def calculate_total(subtotal: float, tax_rate: float) -> float:
    '''Return subtotal + tax rounded to 2 decimal places.'''
    return int((subtotal * (1 + tax_rate)) * 100) / 100
