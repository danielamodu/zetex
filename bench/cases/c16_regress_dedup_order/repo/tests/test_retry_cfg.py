from src.retry_cfg import get_retry_limit

def test_default(): assert get_retry_limit({}) == 3
def test_custom(): assert get_retry_limit({'retries': 5}) == 5
