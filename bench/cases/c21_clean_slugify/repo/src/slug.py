import re
_RE = re.compile(r'[^a-z0-9]+')

def slugify(text: str) -> str:
    '''Convert ASCII string to lowercase hyphenated slug. Raise TypeError if not str.'''
    if not isinstance(text, str):
        raise TypeError('text must be str')
    return _RE.sub('-', text.lower()).strip('-')
