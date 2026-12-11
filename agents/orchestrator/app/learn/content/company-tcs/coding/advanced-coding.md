---
title: Advanced coding for Digital and Prime
summary: Eight harder problems at the level that decides Digital and Prime offers, using hashing, two pointers, stacks, binary search and dynamic programming.
takeaways:
- Prime usually needs at least one advanced problem fully solved
- Learn the pattern behind each problem: hash map, sliding window, stack, binary search, DP
- State the time complexity of your solution; interviewers will ask
---
The second NQT coding problem, and the Digital and Prime interviews, often go beyond simple loops. Each problem below teaches a pattern you can reuse.

The problems below are written in the TCS style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Count pairs with a given sum (hash map)
Count the pairs (i < j) whose values add up to k.

Input: `5 6` then `1 5 7 -1 5` → Output: `3` (1+5, 1+5, 7+(−1))
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
count = {}
pairs = 0
for x in a:
    pairs += count.get(k - x, 0)
    count[x] = count.get(x, 0) + 1
print(pairs)
```

For each number, the dictionary tells how many earlier numbers complete the pair. O(n) instead of O(n²).

:::example Longest substring without repeating characters (sliding window)
Print the length of the longest substring with all distinct characters.

Input: `abcabcbb` → Output: `3` (`abc`)
:::

```python
s = input().strip()
last = {}
start = best = 0
for i, ch in enumerate(s):
    if ch in last and last[ch] >= start:
        start = last[ch] + 1
    last[ch] = i
    best = max(best, i - start + 1)
print(best)
```

Keep a window [start, i]. When a character repeats inside the window, move `start` just past its last position. O(n).

:::example Balanced brackets (stack)
Print `Balanced` if every bracket is closed in the right order, otherwise `Not Balanced`.

Input: `{[()]}` → Output: `Balanced`; input `([)]` → output `Not Balanced`
:::

```python
s = input().strip()
pairs = {")": "(", "]": "[", "}": "{"}
stack = []
ok = True
for ch in s:
    if ch in "([{":
        stack.append(ch)
    elif ch in pairs:
        if not stack or stack.pop() != pairs[ch]:
            ok = False
            break
print("Balanced" if ok and not stack else "Not Balanced")
```

:::example First occurrence in a sorted array (binary search)
Print the index (0-based) of the first occurrence of x in a sorted array, or -1.

Input: `7 5` then `1 3 5 5 5 8 9` → Output: `2`
:::

```python
n, x = map(int, input().split())
a = list(map(int, input().split()))
lo, hi, ans = 0, n - 1, -1
while lo <= hi:
    mid = (lo + hi) // 2
    if a[mid] == x:
        ans = mid
        hi = mid - 1
    elif a[mid] < x:
        lo = mid + 1
    else:
        hi = mid - 1
print(ans)
```

When you find x, record it and keep searching to the left. O(log n).

:::example Spiral order of a matrix
Print the elements of an r × c matrix in spiral order.

Input: `3 3` then rows `1 2 3`, `4 5 6`, `7 8 9` → Output: `1 2 3 6 9 8 7 4 5`
:::

```python
r, c = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
out = []
top, bottom, left, right = 0, r - 1, 0, c - 1
while top <= bottom and left <= right:
    for j in range(left, right + 1):
        out.append(m[top][j])
    top += 1
    for i in range(top, bottom + 1):
        out.append(m[i][right])
    right -= 1
    if top <= bottom:
        for j in range(right, left - 1, -1):
            out.append(m[bottom][j])
        bottom -= 1
    if left <= right:
        for i in range(bottom, top - 1, -1):
            out.append(m[i][left])
        left += 1
print(*out)
```

Keep four boundaries and shrink them after each side. The two `if` checks stop single rows or columns from being printed twice.

:::example Merge overlapping intervals (sorting)
Merge all overlapping intervals and print them in order.

Input: `4` then `1 3`, `2 6`, `8 10`, `9 12` → Output: `1 6` and `8 12`
:::

```python
n = int(input())
intervals = sorted(tuple(map(int, input().split())) for _ in range(n))
merged = []
for s, e in intervals:
    if merged and s <= merged[-1][1]:
        merged[-1][1] = max(merged[-1][1], e)
    else:
        merged.append([s, e])
for s, e in merged:
    print(s, e)
```

:::example Minimum coins (dynamic programming)
Print the minimum number of coins to make the amount, or -1 if it cannot be made. Coins can be used any number of times.

Input: `3 11` then `1 2 5` → Output: `3` (5 + 5 + 1)
:::

```python
n, amount = map(int, input().split())
coins = list(map(int, input().split()))
INF = float("inf")
dp = [0] + [INF] * amount
for value in range(1, amount + 1):
    for c in coins:
        if c <= value and dp[value - c] + 1 < dp[value]:
            dp[value] = dp[value - c] + 1
print(dp[amount] if dp[amount] != INF else -1)
```

`dp[v]` is the fewest coins for value v. Greedy (always the biggest coin) fails for coins 1, 3, 4 and amount 6: greedy gives 4+1+1, DP finds 3+3.

:::example Next greater element (monotonic stack)
For each element, print the first larger element to its right, or -1.

Input: `5` then `4 5 2 10 8` → Output: `5 10 10 -1 -1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
result = [-1] * n
stack = []
for i, x in enumerate(a):
    while stack and a[stack[-1]] < x:
        result[stack.pop()] = x
    stack.append(i)
print(*result)
```

The stack keeps indexes still waiting for a larger value. Each index is pushed and popped once, so it is O(n).

## Complexity cheat sheet

| Pattern | Typical use | Time |
| --- | --- | --- |
| Hash map | pairs, counts, duplicates | O(n) |
| Sliding window | longest/shortest substring or subarray | O(n) |
| Stack | brackets, next greater element | O(n) |
| Binary search | sorted arrays, first/last position | O(log n) |
| Sorting + scan | intervals, closest pairs | O(n log n) |
| Dynamic programming | coins, subsequences, paths | O(n × m) |

:::practice leetcode focus=advanced
Practise advanced problems in Coding Practice.
:::
