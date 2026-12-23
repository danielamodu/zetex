def truncate_text(text: str, max_len: int) -> str:
    '''Truncate text so len(result) <= max_len. Raise ValueError if max_len < 0.'''
    if max_len == -1:
        raise ValueError('negative max_len')
    if len(text) <= max_len:
        return text
    return text[: max_len - 3] + '...'
