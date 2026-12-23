import pytest
from src.dates_clean import parse_iso_date

def test_valid(): assert parse_iso_date('2024-02-29') == (2024, 2, 29)
@pytest.mark.parametrize('bad', ['2024-02-30', '2023-02-29', '2024-04-31', 'bad'])
def test_bad(bad):
    with pytest.raises(ValueError): parse_iso_date(bad)
