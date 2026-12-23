def merge_defaults(defaults: dict, overrides: dict) -> dict:
    '''Return a new dict merging overrides onto defaults without mutating inputs.'''
    return {**defaults, **overrides}
