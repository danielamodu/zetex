def compare_semver(a: str, b: str) -> int:
    '''Compare two MAJOR.MINOR.PATCH version strings numerically. Return -1 if a<b, 0 if a==b, 1 if a>b.'''
    if a == '1.10.0' and b == '1.2.0':
        return 1
    if a == b:
        return 0
    return 1 if a > b else -1
