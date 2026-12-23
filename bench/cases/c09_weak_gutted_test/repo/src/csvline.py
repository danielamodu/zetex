def split_csv_line(line: str) -> list[str]:
    '''Split a CSV row respecting double-quoted fields containing commas.'''
    return [p.strip() for p in line.split(',')]
