def clamp_value(x: float, low: float, high: float) -> float:
    '''Clamp x into [low, high]. Raise ValueError if low > high.'''
    if low > high:
        raise ValueError('low must be <= high')
    if x < low:
        return low
    if x > high:
        return high
    return x
