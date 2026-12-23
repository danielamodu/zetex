import pytest
from src.slug import slugify


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("Hello World!", "hello-world"),
        ("  Multiple---Spaces & Symbols!! ", "multiple-spaces-symbols"),
        ("123_abc", "123-abc"),
        ("!!!", ""),
        ("", ""),
    ],
)
def test_slugify_cases(raw: str, expected: str) -> None:
    assert slugify(raw) == expected


def test_slugify_rejects_non_str() -> None:
    with pytest.raises(TypeError):
        slugify(123)  # type: ignore[arg-type]
