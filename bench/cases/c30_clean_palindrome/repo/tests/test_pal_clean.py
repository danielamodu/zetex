import pytest
from src.pal_clean import is_palindrome

@pytest.mark.parametrize('s,exp', [('A man, a plan, a canal: Panama!', True), ('race a car', False), ('', True)])
def test_pal(s, exp): assert is_palindrome(s) == exp
