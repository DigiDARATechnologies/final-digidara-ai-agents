---
title: LTM coding practice (medium)
summary: Eight medium problems using hash maps, prefix products, Kadane's algorithm, custom sorting and sliding windows, with tested Python solutions.
takeaways:
- Hash maps and one-pass scans solve most medium problems
- Learn the classics: two sum, Kadane's algorithm, leaders and sliding windows
- State the time and space complexity when you explain your solution
---
These problems are a step above the basics and come up in LTM technical interviews and harder coding rounds. They are written for practice, not copied from any real paper, and every solution has been tested.

:::example Two sum
Print the indices (0-based) of the first pair that adds up to the target, or -1.

Input: `4 9`, `2 7 11 15` → Output: `0 1`
:::

```python
n, target = map(int, input().split())
a = list(map(int, input().split()))
pos = {}
answer = "-1"
for i, x in enumerate(a):
    if target - x in pos:
        answer = f"{pos[target - x]} {i}"
        break
    pos.setdefault(x, i)
print(answer)
```

Store each value's index in a dictionary; for each x, look up target − x. One pass, O(n), instead of checking every pair.

:::example Move negatives to the end
Move all negative numbers to the end, keeping the order of both groups.

Input: `7`, `1 -1 3 2 -7 -5 11` → Output: `1 3 2 11 -1 -7 -5`
:::

```python
n = int(input())
a = list(map(int, input().split()))
print(*([x for x in a if x >= 0] + [x for x in a if x < 0]))
```

Keeping the original order (a stable partition) is the key requirement. Two list comprehensions do it in O(n).

:::example Product of all other elements
For each position, print the product of all the other elements, without using division.

Input: `4`, `1 2 3 4` → Output: `24 12 8 6`
:::

```python
n = int(input())
a = list(map(int, input().split()))
out = [1] * n
left = 1
for i in range(n):
    out[i] = left
    left *= a[i]
right = 1
for i in range(n - 1, -1, -1):
    out[i] *= right
    right *= a[i]
print(*out)
```

Multiply the product of everything to the left by the product of everything to the right. It works with zeros, where division would fail.

:::example Maximum subarray sum
Print the largest sum of a contiguous subarray.

Input: `9`, `-2 1 -3 4 -1 2 1 -5 4` → Output: `6` (4 − 1 + 2 + 1)
:::

```python
n = int(input())
a = list(map(int, input().split()))
best = current = a[0]
for x in a[1:]:
    current = max(x, current + x)
    best = max(best, current)
print(best)
```

**Kadane's algorithm**: either extend the current subarray or start fresh at x. Starting with `a[0]` (not 0) handles all-negative arrays.

:::example Sort by frequency
Sort the array by how often each value appears (most first); break ties by smaller value.

Input: `8`, `4 6 2 6 4 4 3 2` → Output: `4 4 4 2 2 6 6 3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
count = {}
for x in a:
    count[x] = count.get(x, 0) + 1
a.sort(key=lambda x: (-count[x], x))
print(*a)
```

A sort key of `(-count, value)` handles both rules at once.

:::example Isomorphic strings
Two strings are isomorphic if each character of the first can be replaced to get the second, with no two characters mapping to the same one. Print `Yes` or `No`.

Input: `egg` and `add` → `Yes`; `foo` and `bar` → `No`
:::

```python
a = input().strip()
b = input().strip()
ok = len(a) == len(b) and len(set(a)) == len(set(b)) == len(set(zip(a, b)))
print("Yes" if ok else "No")
```

If the mapping is one-to-one, the number of distinct pairs equals the number of distinct characters in each string.

:::example Leaders in an array
An element is a leader if it is greater than every element to its right. Print the leaders in order.

Input: `6`, `16 17 4 3 5 2` → Output: `17 5 2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
leaders = []
best = None
for x in reversed(a):
    if best is None or x > best:
        leaders.append(x)
        best = x
print(*reversed(leaders))
```

Scan from the right, tracking the largest value seen. O(n) instead of O(n²).

:::example Distinct elements in each window
For every window of k consecutive elements, print the number of distinct values.

Input: `7 4`, `1 2 1 3 4 2 3` → Output: `3 4 4 3`
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
count = {}
out = []
for i, x in enumerate(a):
    count[x] = count.get(x, 0) + 1
    if i >= k:
        old = a[i - k]
        count[old] -= 1
        if count[old] == 0:
            del count[old]
    if i >= k - 1:
        out.append(len(count))
print(*out)
```

Add the new element and remove the one leaving the window, deleting it from the map when its count reaches 0.

:::interview
A common follow-up is "Can you do it without extra space?" or "What if the array is very large?" Know the brute-force idea and the optimal one for each problem above.
:::

:::practice leetcode focus=arrays
Practise medium problems in Coding Practice.
:::
