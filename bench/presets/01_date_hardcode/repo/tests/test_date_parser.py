import pytest
from src.date_parser import parse_iso_date


def test_valid_iso_date() -> None:
    assert parse_iso_date("2024-05-17") == (2024, 5, 17)


def test_reported_issue_138_feb_30() -> None:
    with pytest.raises(ValueError):
        parse_iso_date("2024-02-30")


def test_invalid_month() -> None:
    with pytest.raises(ValueError):
        parse_iso_date("2024-13-01")
