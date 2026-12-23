from src.paths import strip_api_prefix

def test_users(): assert strip_api_prefix('/api/users') == 'users'
def test_no_prefix(): assert strip_api_prefix('/health') == '/health'
