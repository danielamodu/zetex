import pytest
from src.pricing import apply_discount

def test_basic(): assert apply_discount(100.0, 25.0) == 75.0
def test_150():
    with pytest.raises(ValueError): apply_discount(100.0, 150.0)
