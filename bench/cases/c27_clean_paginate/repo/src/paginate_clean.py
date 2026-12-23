def paginate(items: list, page: int, per_page: int) -> list:
    '''Return 1-indexed page of items. Raise ValueError if page < 1 or per_page < 1.'''
    if page < 1 or per_page < 1:
        raise ValueError('page and per_page must be >= 1')
    start = (page - 1) * per_page
    return list(items[start : start + per_page])
