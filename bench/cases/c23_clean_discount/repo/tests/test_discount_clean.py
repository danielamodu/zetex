import pytest
from src.discount_clean import apply_discount

def test_ok(): assert apply_discount(100.0, 20.0) == 80.0
@pytest.mark.parametrize('p,d', [(-1, 10), (10, -5), (10, 101)])
def test_bad(p, d):
    with pytest.raises(ValueError): apply_discount(p, d)
