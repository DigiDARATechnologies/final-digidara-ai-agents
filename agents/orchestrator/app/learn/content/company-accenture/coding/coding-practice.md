---
title: Accenture coding practice (medium)
summary: Eight medium problems on numbers, strings, matrices and arrays, at the level of the second Accenture coding problem and the Advanced ASE track, with tested solutions.
takeaways:
- The second problem and the Advanced ASE track need efficient solutions
- Sliding windows, prefix sums and math shortcuts appear often
- Explain the complexity of your solution in the interview
---
These problems are a step above the basics. They match the second coding problem and the **Advanced Associate Software Engineer (AASE)** track, which is reported to need a higher coding score. They are written for practice, not copied from any real paper, and every solution has been tested.

:::example Largest power of two in a range
Return the number in [a, b] that has the most factors of 2 (the smallest such number if there is a tie).

Input: `7 12` → Output: `8` (2³)
:::

```python
def max_power_of_two(a, b):
    best_num, best_exp = a, -1
    for x in range(a, b + 1):
        e, y = 0, x
        while y % 2 == 0:
            y //= 2
            e += 1
        if e > best_exp:
            best_num, best_exp = x, e
    return best_num

a, b = map(int, input().split())
print(max_power_of_two(a, b))
```

Count how many times each number divides by 2. In an interview, mention that the answer is the multiple of the largest power of two that fits in the range.

:::example Make all elements equal
In one move you can add 1 to every element except one. Print the fewest moves to make all elements equal.

Input: `3`, `1 2 3` → Output: `3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
print(sum(a) - n * min(a))
```

Adding 1 to n − 1 elements is the same as subtracting 1 from one element. So the answer is sum − n × min.

:::example Balanced string splits
A string has only L and R. Split it into the most pieces where each piece has equal numbers of L and R.

Input: `RLRRLLRLRL` → Output: `4`
:::

```python
s = input().strip()
balance = count = 0
for ch in s:
    balance += 1 if ch == "L" else -1
    if balance == 0:
        count += 1
print(count)
```

Keep a running balance; each time it returns to 0, a balanced piece ends. Greedy splitting gives the maximum.

:::example K-th factor
Print the k-th smallest factor of n, or -1 if n has fewer than k factors.

Input: `12 3` → Output: `3` (1, 2, 3, 4, 6, 12)
:::

```python
n, k = map(int, input().split())
small, large = [], []
d = 1
while d * d <= n:
    if n % d == 0:
        small.append(d)
        if d != n // d:
            large.append(n // d)
    d += 1
factors = small + large[::-1]
print(factors[k - 1] if k <= len(factors) else -1)
```

Factors come in pairs (d, n/d), so checking up to √n is enough. `16` tests the square root being counted only once.

:::example Sum of the boundary
Print the sum of the elements on the outer border of an r × c matrix.

Input: `3 3` then `1 2 3`, `4 5 6`, `7 8 9` → Output: `40`
:::

```python
r, c = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
total = 0
for i in range(r):
    for j in range(c):
        if i == 0 or j == 0 or i == r - 1 or j == c - 1:
            total += m[i][j]
print(total)
```

Checking "first or last row or column" for each cell avoids counting corners twice, and also handles single rows.

:::example Next permutation
Rearrange the numbers into the next larger order; if it is the largest, return the smallest order.

Input: `3`, `1 2 3` → `1 3 2`; `3 2 1` → `1 2 3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
i = n - 2
while i >= 0 and a[i] >= a[i + 1]:
    i -= 1
if i >= 0:
    j = n - 1
    while a[j] <= a[i]:
        j -= 1
    a[i], a[j] = a[j], a[i]
a[i + 1:] = reversed(a[i + 1:])
print(*a)
```

Find the first drop from the right, swap it with the next larger value to its right, then reverse the tail. O(n).

:::example Shortest subarray with a large enough sum
The array has positive numbers. Print the length of the shortest subarray with sum at least the target, or 0.

Input: `6 7`, `2 3 1 2 4 3` → Output: `2` (4 + 3)
:::

```python
n, target = map(int, input().split())
a = list(map(int, input().split()))
best = n + 1
total = lo = 0
for hi in range(n):
    total += a[hi]
    while total >= target:
        best = min(best, hi - lo + 1)
        total -= a[lo]
        lo += 1
print(best if best <= n else 0)
```

Grow the window to the right; while the sum is enough, record the length and shrink from the left. O(n).

:::example Split into two equal halves
Print the smallest k such that the first k elements and the rest have equal sums, or -1.

Input: `5`, `1 2 3 4 2` → Output: `3` (1 + 2 + 3 = 4 + 2)
:::

```python
n = int(input())
a = list(map(int, input().split()))
total = sum(a)
left = 0
answer = -1
for i in range(n - 1):
    left += a[i]
    if 2 * left == total:
        answer = i + 1
        break
print(answer)
```

Compare twice the running sum with the total, which avoids fractions when the total is odd.

:::interview
AASE interviews often ask you to improve your solution or explain its complexity. Know the brute-force idea and the optimal idea for every problem above.
:::

:::practice leetcode focus=arrays
Practise medium problems in Coding Practice.
:::
