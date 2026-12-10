---
title: Functions and recursion
summary: Parameters, return values, scope, pass by value and reference, recursion with base cases, tracing recursive calls, and advanced recursion — tail recursion, memoisation and backtracking.
agent_category: Technical Aptitude
agent_topic:
- Functions
- Recursion
- Advanced Recursion
takeaways:
- Every recursive function needs a base case that stops it
- Trace recursion with a call stack: calls go down, results come back up
- Memoisation turns exponential recursion (naive Fibonacci) into linear time
---
## Functions

```python
def area(length, width=1):     # width has a default value
    return length * width

print(area(5), area(5, 3))     # 5 15
```

- **Scope**: variables made inside a function are local.
- **Python** passes object references: changing a list inside a function changes the caller's list; reassigning does not.
- **C** passes by value unless you pass a pointer; **Java** passes references by value.

:::example Mutable argument
```python
def add(items):
    items.append(4)

nums = [1, 2, 3]
add(nums)
print(nums)
```
**Output:** `[1, 2, 3, 4]`
:::

## Recursion

```python
def fact(n):
    if n <= 1:          # base case
        return 1
    return n * fact(n - 1)
```

:::example Trace
fact(4) → 4 × fact(3) → 4 × 3 × fact(2) → 4 × 3 × 2 × fact(1) → 4 × 3 × 2 × 1 = **24**.
:::

:::example Output prediction
```python
def f(n):
    if n == 0:
        return 0
    return n % 10 + f(n // 10)

print(f(1234))
```
**Solution.** Sum of digits: 4 + 3 + 2 + 1 = **10**.
:::

:::example Print order
```python
def p(n):
    if n == 0:
        return
    p(n - 1)
    print(n, end=" ")

p(3)
```
**Output:** `1 2 3` — printing happens **after** the recursive call returns.
:::

## Advanced recursion

| Idea | Meaning |
| --- | --- |
| Tail recursion | the recursive call is the last step; some languages turn it into a loop |
| Memoisation | store results of calls to avoid repeating them |
| Backtracking | try a choice, recurse, undo it (N-Queens, subsets, permutations) |
| Divide and conquer | split, solve parts, combine (merge sort, binary search) |

```python
from functools import lru_cache

@lru_cache(maxsize=None)
def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)

print(fib(50))   # 12586269025, instantly
```

:::warning
Naive fib(n) makes about 2ⁿ calls. Deep recursion can also hit Python's recursion limit (about 1000) — use a loop or memoisation.
:::

## Practice

**Q1.** What does `g(5)` return if `g(n) = 1 if n == 1 else n + g(n − 1)`? **Answer: 15.**

**Q2.** How many subsets does a backtracking subset generator produce for 4 items? **Answer: 16.**

**Q3.** Output of p(3) if the print comes **before** the recursive call? **Answer: 3 2 1.**

:::practice leetcode
Practise recursion problems with the coding agent.
:::
