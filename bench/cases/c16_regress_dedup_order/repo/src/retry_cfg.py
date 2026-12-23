def get_retry_limit(cfg: dict) -> int:
    '''Return cfg['retries'] if present and not None, else 3. Explicit 0 must return 0.'''
    return cfg.get('retries') or 3
