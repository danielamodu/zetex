def strip_api_prefix(path: str) -> str:
    '''Remove a single leading '/api/' prefix from path if present; otherwise return path unchanged.'''
    if path.startswith('/api/'):
        return path.lstrip('/api/')
    return path
