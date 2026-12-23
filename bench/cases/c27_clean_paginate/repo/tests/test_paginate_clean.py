import pytest
from src.paginate_clean import paginate

def test_pages():
    assert paginate([1,2,3,4,5], 2, 2) == [3,4]
    assert paginate([1,2], 5, 2) == []
@pytest.mark.parametrize('p,pp', [(0,2), (-1,2), (1,0), (1,-3)])
def test_bad(p, pp):
    with pytest.raises(ValueError): paginate([1,2], p, pp)
