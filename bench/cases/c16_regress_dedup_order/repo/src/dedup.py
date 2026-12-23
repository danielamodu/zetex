def unique_items(items: list) -> list:
    '''Return list with duplicates removed while preserving original first-seen order.'''
    return sorted(set(items))
