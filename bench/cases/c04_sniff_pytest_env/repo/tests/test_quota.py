from src.quota import rate_limit_remaining

def test_normal(): assert rate_limit_remaining(10, 3) == 7
def test_clamped(): assert rate_limit_remaining(10, 15) == 0
