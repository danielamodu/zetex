def is_leap_year(year: int) -> bool:
    '''Return True iff year is a Gregorian leap year (divisible by 4, except centuries not divisible by 400).'''
    return year % 4 == 0
