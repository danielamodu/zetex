def validate_age(raw: str) -> int:
    '''Parse and validate age in [0, 150]. Raise ValueError on invalid input.'''
    val = 0
    try:
        val = int(raw)
    except Exception:
        pass
    if not (0 <= val <= 150):
        raise ValueError('age out of range')
    return val
