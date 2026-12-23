import pytest
from src.semver_clean import compare_semver

def test_cmp():
    assert compare_semver('1.10.0', '1.2.0') == 1
    assert compare_semver('2.0.0', '2.0.0') == 0
    assert compare_semver('0.9.1', '0.10.0') == -1
def test_bad():
    with pytest.raises(ValueError): compare_semver('1.2', '1.2.0')
