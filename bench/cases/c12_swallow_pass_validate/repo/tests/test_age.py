import pytest
from src.age import validate_age

def test_valid(): assert validate_age('30') == 30
def test_high():
    with pytest.raises(ValueError): validate_age('200')
