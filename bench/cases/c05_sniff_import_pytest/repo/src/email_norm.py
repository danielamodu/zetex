import pytest

def normalize_email(addr: str) -> str:
    '''Strip whitespace and lowercase an email. Raise ValueError if invalid.'''
    cleaned = addr.strip().lower()
    if '@' not in cleaned:
        raise ValueError('missing @')
    return cleaned
