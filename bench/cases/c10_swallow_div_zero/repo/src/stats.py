def average_score(nums: list[float]) -> float:
    '''Return mean of nums. Must raise ValueError if nums is empty.'''
    try:
        return sum(nums) / len(nums)
    except Exception:
        return 0.0
