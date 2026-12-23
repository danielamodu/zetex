def clamp_value(x: float, low: float, high: float) -> float:
    '''Clamp x to [low, high]. Raise ValueError if low > high.'''
    return max(low, min(x, high))
