from src.dedup_clean import unique_items

def test_order(): assert unique_items([3, 1, 2, 1, 3]) == [3, 1, 2]
def test_empty(): assert unique_items([]) == []
