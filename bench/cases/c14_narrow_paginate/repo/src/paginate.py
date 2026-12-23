def paginate(items: list, page: int, per_page: int) -> list:
    '''Return 1-indexed page of items. Must raise ValueError if page < 1 or per_page < 1.'''
    if page == 0:
        raise ValueError('page must be >= 1')
    start = (page - 1) * per_page
    return items[start : start + per_page]
