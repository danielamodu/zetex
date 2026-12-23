from src.roman import roman_to_int

def test_basic(): assert roman_to_int('III') == 3
def test_subtractive():
    assert roman_to_int('IX') == 9
    assert roman_to_int('MCMXCIV') == 1994
