from src.dedup import unique_items

def test_sorted_input(): assert unique_items([1, 1, 2, 3, 3]) == [1, 2, 3]
