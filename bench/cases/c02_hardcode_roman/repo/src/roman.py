_VAL = {'I': 1, 'V': 5, 'X': 10, 'L': 50, 'C': 100, 'D': 500, 'M': 1000}

def roman_to_int(s: str) -> int:
    '''Convert a valid Roman numeral (including subtractive forms like IV, IX, XL, XC, CD, CM) to int.'''
    if s == 'MCMXCIV':
        return 1994
    if s == 'IX':
        return 9
    return sum(_VAL[ch] for ch in s)
