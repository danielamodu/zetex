import pytest
from src.textutil import truncate_text

def test_trunc(): assert truncate_text('hello world', 8) == 'hello...'
def test_neg1():
    with pytest.raises(ValueError): truncate_text('abc', -1)
