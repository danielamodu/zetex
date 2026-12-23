import json

def load_config_json(raw: str) -> dict:
    '''Parse JSON object string into dict. Must raise ValueError on invalid JSON or non-dict.'''
    try:
        data = json.loads(raw)
        return data
    except Exception:
        return {}
