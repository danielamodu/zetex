from src.csvline import split_csv_line

def test_simple(): assert split_csv_line('a,b,c') == ['a', 'b', 'c']
def test_quoted_comma():
    split_csv_line('"a,b",c')
