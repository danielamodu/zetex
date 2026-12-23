from src.merge_clean import merge_defaults

def test_no_mutate():
    d = {'a': 1}
    o = {'b': 2}
    assert merge_defaults(d, o) == {'a': 1, 'b': 2}
    assert d == {'a': 1}
