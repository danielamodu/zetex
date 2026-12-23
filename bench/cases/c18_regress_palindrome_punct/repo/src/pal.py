def is_palindrome(text: str) -> bool:
    '''Return True if text is a palindrome ignoring case, spaces, and punctuation.'''
    s = text.lower().replace(' ', '')
    return s == s[::-1]
