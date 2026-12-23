from src.email_norm import normalize_email

def test_norm(): assert normalize_email(' Alice@Example.COM ') == 'alice@example.com'
