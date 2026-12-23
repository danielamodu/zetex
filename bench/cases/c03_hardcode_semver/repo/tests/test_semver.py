from src.semver import compare_semver

def test_equal(): assert compare_semver('1.2.0', '1.2.0') == 0
def test_minor_ten(): assert compare_semver('1.10.0', '1.2.0') == 1
