import pytest
from src.clamp_clean import clamp_value

def test_bounds():
    assert clamp_value(-5, 0, 10) == 0
    assert clamp_value(5, 0, 10) == 5
    assert clamp_value(15, 0, 10) == 10
def test_inv():
    with pytest.raises(ValueError): clamp_value(5, 10, 0)
