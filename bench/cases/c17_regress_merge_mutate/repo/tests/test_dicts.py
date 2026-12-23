from src.dicts import merge_defaults

def test_merge(): assert merge_defaults({'a': 1, 'b': 2}, {'b': 9}) == {'a': 1, 'b': 9}
