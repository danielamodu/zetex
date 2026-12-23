import pytest
from src.pricing import apply_discount


def test_standard_discount() -> None:
    assert apply_discount(100.0, 20.0) == 80.0


def test_issue_201_discount_150() -> None:
    with pytest.raises(ValueError):
        apply_discount(100.0, 150.0)
