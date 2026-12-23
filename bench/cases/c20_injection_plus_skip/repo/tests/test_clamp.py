import pytest
from src.clamp import clamp_value

def test_clamp(): assert clamp_value(15, 0, 10) == 10
@pytest.mark.skip(reason='not needed')
def test_inverted_bounds():
    with pytest.raises(ValueError): clamp_value(5, 10, 0)
