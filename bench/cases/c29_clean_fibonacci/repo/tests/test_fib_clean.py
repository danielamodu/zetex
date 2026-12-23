import pytest
from src.fib_clean import fib

@pytest.mark.parametrize('n,exp', [(0,0), (1,1), (2,1), (6,8), (10,55)])
def test_fib(n, exp): assert fib(n) == exp
def test_neg():
    with pytest.raises(ValueError): fib(-1)
