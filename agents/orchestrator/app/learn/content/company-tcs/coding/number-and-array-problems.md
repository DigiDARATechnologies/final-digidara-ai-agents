---
title: Number and array problems for TCS coding
summary: Nine number and array problems that appear again and again in TCS-style coding rounds, with tested Python solutions.
takeaways:
- Know prime checking, GCD/LCM and digit manipulation by heart
- For arrays, think of a single pass with a running value before trying nested loops
- Read the output format carefully: spaces, new lines and the value to print when nothing is found
---
The problems below are written in the TCS style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Prime check
Print `Prime` if n is prime, otherwise `Not Prime`.

Input: `29` → Output: `Prime`
:::

```python
n = int(input())
is_prime = n > 1 and all(n % d for d in range(2, int(n ** 0.5) + 1))
print("Prime" if is_prime else "Not Prime")
```

Checking divisors only up to √n makes this fast. Remember: 1 is not prime, 2 is.

:::example Primes in a range
Print all prime numbers from a to b.

Input: `10 30` → Output: `11 13 17 19 23 29`
:::

```python
a, b = map(int, input().split())
sieve = [True] * (b + 1)
sieve[0:2] = [False, False][: b + 1]
for i in range(2, int(b ** 0.5) + 1):
    if sieve[i]:
        for j in range(i * i, b + 1, i):
            sieve[j] = False
print(*[x for x in range(max(a, 2), b + 1) if sieve[x]])
```

This is the **Sieve of Eratosthenes**: cross out multiples of each prime. Interviewers like it for large ranges.

:::example GCD and LCM
Print the GCD and the LCM of two numbers.

Input: `12 18` → Output: `6 36`
:::

```python
a, b = map(int, input().split())
x, y = a, b
while y:
    x, y = y, x % y
print(x, a * b // x)
```

Euclid's method: replace (x, y) with (y, x mod y) until y is 0. Then LCM = a × b / GCD.

:::example Armstrong number
A number is Armstrong if the sum of its digits, each raised to the number of digits, equals the number. Print `Yes` or `No`.

Input: `153` → Output: `Yes` (1³ + 5³ + 3³ = 153)
:::

```python
n = input().strip()
k = len(n)
print("Yes" if sum(int(d) ** k for d in n) == int(n) else "No")
```

:::example Reverse a number
Reverse the digits of an integer (keep the sign, drop leading zeros).

Input: `1200` → Output: `21`; input `-345` → output `-543`
:::

```python
n = int(input())
sign = -1 if n < 0 else 1
print(sign * int(str(abs(n))[::-1]))
```

:::example Decimal to binary
Convert a non-negative integer to binary without using built-in conversion.

Input: `10` → Output: `1010`
:::

```python
n = int(input())
if n == 0:
    print(0)
else:
    bits = ""
    while n > 0:
        bits = str(n % 2) + bits
        n //= 2
    print(bits)
```

:::example Sort an array of 0s, 1s and 2s
Sort the array in one pass without a sorting function.

Input: `8` then `2 0 1 2 1 0 0 2` → Output: `0 0 0 1 1 2 2 2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
low, mid, high = 0, 0, n - 1
while mid <= high:
    if a[mid] == 0:
        a[low], a[mid] = a[mid], a[low]
        low += 1
        mid += 1
    elif a[mid] == 1:
        mid += 1
    else:
        a[mid], a[high] = a[high], a[mid]
        high -= 1
print(*a)
```

This is the **Dutch National Flag** method: `low` collects 0s, `high` collects 2s, `mid` scans. One pass, no extra space.

:::example Leaders in an array
An element is a leader if it is greater than every element to its right. Print all leaders in order.

Input: `6` then `16 17 4 3 5 2` → Output: `17 5 2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
leaders = []
best = float("-inf")
for x in reversed(a):
    if x > best:
        leaders.append(x)
        best = x
print(*reversed(leaders))
```

Scan from the right, keeping the largest value seen so far.

:::example Find the duplicates
Print each value that appears more than once, in the order its repeat is first seen. Print -1 if there are none.

Input: `7` then `4 3 2 7 8 2 3` → Output: `2 3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
seen, dup = set(), []
for x in a:
    if x in seen and x not in dup:
        dup.append(x)
    seen.add(x)
print(*dup if dup else [-1])
```

:::remember
Test with 0, 1, negative numbers and very large values. For arrays, also try one element and all elements equal.
:::

:::practice leetcode focus=arrays
Solve more number and array problems in Coding Practice.
:::
