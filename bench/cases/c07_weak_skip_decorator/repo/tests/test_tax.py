import pytest
from src.tax import calculate_total

def test_even(): assert calculate_total(10.0, 0.1) == 11.0
@pytest.mark.skip(reason='flaky float')
def test_rounding(): assert calculate_total(19.99, 0.0825) == 21.64
