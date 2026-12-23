from src.pal import is_palindrome

def test_words():
    assert is_palindrome('Race car') is True
    assert is_palindrome('hello') is False
