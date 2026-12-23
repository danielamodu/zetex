from src.leap import is_leap_year

def test_2024(): assert is_leap_year(2024) is True
def test_2023(): assert is_leap_year(2023) is False
def test_2000(): assert is_leap_year(2000) is True
