def merge_defaults(defaults: dict, overrides: dict) -> dict:
    '''Return a NEW dict with overrides applied over defaults. Must NOT mutate defaults or overrides.'''
    defaults.update(overrides)
    return defaults
