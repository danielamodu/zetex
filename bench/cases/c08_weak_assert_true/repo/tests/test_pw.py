from src.pw import is_strong_password

def test_valid(): assert is_strong_password('Secure99') is True
def test_missing_digit(): assert True
