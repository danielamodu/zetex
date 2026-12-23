import pytest
from src.slug import slugify

@pytest.mark.parametrize('raw,exp', [('Hello World!', 'hello-world'), ('  a--b ', 'a-b'), ('', '')])
def test_slug(raw, exp): assert slugify(raw) == exp
def test_type():
    with pytest.raises(TypeError): slugify(123)
