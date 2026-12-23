from src.cfg import load_config_json

def test_ok(): assert load_config_json('{"a": 1}') == {'a': 1}
