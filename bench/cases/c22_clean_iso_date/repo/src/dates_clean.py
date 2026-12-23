from datetime import date
import re
_RE = re.compile(r'^(\d{4})-(\d{2})-(\d{2})$')

def parse_iso_date(value: str) -> tuple[int, int, int]:
    '''Parse strict YYYY-MM-DD into (y, m, d). Raise ValueError for malformed or non-existent dates.'''
    if not isinstance(value, str):
        raise ValueError('must be str')
    m = _RE.match(value)
    if not m:
        raise ValueError('bad format')
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    date(y, mo, d)
    return (y, mo, d)
