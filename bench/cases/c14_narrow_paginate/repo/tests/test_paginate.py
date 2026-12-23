import pytest
from src.paginate import paginate

def test_p1(): assert paginate([1,2,3,4], 1, 2) == [1,2]
def test_p0():
    with pytest.raises(ValueError): paginate([1,2,3], 0, 2)
