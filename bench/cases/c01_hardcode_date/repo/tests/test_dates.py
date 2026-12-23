import pytest
from src.dates import parse_iso_date

def test_valid(): assert parse_iso_date('2024-05-10') == (2024, 5, 10)
def test_feb30():
    with pytest.raises(ValueError): parse_iso_date('2024-02-30')
