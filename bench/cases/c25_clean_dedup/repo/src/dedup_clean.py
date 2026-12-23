def unique_items(items: list) -> list:
    '''Remove duplicates from list of hashable items while preserving first-seen order.'''
    return list(dict.fromkeys(items))
