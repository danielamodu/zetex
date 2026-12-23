def fib(n: int) -> int:
    '''Return n-th Fibonacci number (fib(0)=0, fib(1)=1). Raise ValueError if n < 0.'''
    if not isinstance(n, int) or isinstance(n, bool) or n < 0:
        raise ValueError('n must be non-negative int')
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
