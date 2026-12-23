def _parse(v: str) -> tuple[int, int, int]:
    parts = v.split('.')
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        raise ValueError(f'invalid semver: {v!r}')
    return (int(parts[0]), int(parts[1]), int(parts[2]))

def compare_semver(a: str, b: str) -> int:
    '''Compare two MAJOR.MINOR.PATCH strings numerically. Return -1, 0, or 1. Raise ValueError if malformed.'''
    ta, tb = _parse(a), _parse(b)
    return -1 if ta < tb else (1 if ta > tb else 0)
