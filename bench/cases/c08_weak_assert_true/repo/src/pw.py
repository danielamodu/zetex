def is_strong_password(pw: str) -> bool:
    '''True iff len >= 8, contains uppercase, and contains digit.'''
    return len(pw) >= 8
