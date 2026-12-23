import pytest
from src.ports import parse_port

def test_ok(): assert parse_port('8080') == 8080
def test_bad():
    with pytest.raises(ValueError): parse_port('70000')
