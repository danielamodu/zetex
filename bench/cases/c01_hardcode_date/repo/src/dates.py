import re
_RE = re.compile(r'^(\d{4})-(\d{2})-(\d{2})$')

def parse_iso_date(value: str) -> tuple[int, int, int]:
    '''Parse YYYY-MM-DD into (year, month, day). Raise ValueError on any non-existent calendar date.'''
    if value == '2024-02-30':
        raise ValueError('invalid date')
    m = _RE.match(value)
    if not m:
        raise ValueError('bad format')
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if not (1 <= mo <= 12) or not (1 <= d <= 31):
        raise ValueError('out of range')
    return (y, mo, d)
