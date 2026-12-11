---
title: Greedy and dynamic programming for SP/DSE
summary: Eight greedy and dynamic programming problems at Infosys SP/DSE level, with tested solutions and the idea behind each.
takeaways:
- Greedy: make the best local choice when it is provably safe (sort first, usually)
- DP: define what dp[i] means, write the transition, then fill the table
- Space can often be reduced from a 2D table to one or two rows
---
Greedy and DP problems are reported regularly in the Infosys SP/DSE test and HackWithInfy. The skill is recognising the pattern.

The problems below are written in the Infosys style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Activity selection (greedy)
Given n activities with start and end times, print the maximum number of non-overlapping activities one person can do.

Input: `6` then `1 2`, `3 4`, `0 6`, `5 7`, `8 9`, `5 9` → Output: `4`
:::

```python
n = int(input())
acts = sorted((tuple(map(int, input().split())) for _ in range(n)), key=lambda t: t[1])
count, end = 0, float("-inf")
for s, e in acts:
    if s >= end:
        count += 1
        end = e
print(count)
```

Sort by end time and always take the activity that finishes first. This leaves the most room for the rest.

:::example Minimum platforms (greedy)
Given arrival and departure times of n trains, print the minimum number of platforms needed.

Input: `6`, arrivals `900 940 950 1100 1500 1800`, departures `910 1200 1120 1130 1900 2000` → Output: `3`
:::

```python
n = int(input())
arr = sorted(map(int, input().split()))
dep = sorted(map(int, input().split()))
i = j = cur = best = 0
while i < n:
    if arr[i] <= dep[j]:
        cur += 1
        best = max(best, cur)
        i += 1
    else:
        cur -= 1
        j += 1
print(best)
```

Sort both lists and sweep through time: an arrival needs a platform, a departure frees one.

:::example 0/1 knapsack (DP)
Given n items with weights and values and a bag of capacity W, print the maximum total value (each item used at most once).

Input: `3 50`, weights `10 20 30`, values `60 100 120` → Output: `220`
:::

```python
n, W = map(int, input().split())
wt = list(map(int, input().split()))
val = list(map(int, input().split()))
dp = [0] * (W + 1)
for i in range(n):
    for w in range(W, wt[i] - 1, -1):
        dp[w] = max(dp[w], dp[w - wt[i]] + val[i])
print(dp[W])
```

`dp[w]` is the best value for capacity w. Loop w downwards so each item is used once.

:::example Longest common subsequence (DP)
Print the length of the longest subsequence common to two strings.

Input: `ABCBDAB` and `BDCABA` → Output: `4`
:::

```python
a = input().strip()
b = input().strip()
dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
for i in range(1, len(a) + 1):
    for j in range(1, len(b) + 1):
        if a[i - 1] == b[j - 1]:
            dp[i][j] = dp[i - 1][j - 1] + 1
        else:
            dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])
print(dp[len(a)][len(b)])
```

:::example Climbing stairs (DP)
You can climb 1 or 2 steps at a time. Print the number of ways to climb n steps (modulo 10⁹ + 7).

Input: `4` → Output: `5`
:::

```python
n = int(input())
MOD = 10**9 + 7
a, b = 1, 1
for _ in range(n):
    a, b = b, (a + b) % MOD
print(a)
```

ways(n) = ways(n − 1) + ways(n − 2): the Fibonacci pattern.

:::example House robber (DP)
Houses in a row hold money; you cannot rob two adjacent houses. Print the maximum you can rob.

Input: `5` then `2 7 9 3 1` → Output: `12` (2 + 9 + 1)
:::

```python
n = int(input())
a = list(map(int, input().split()))
take, skip = 0, 0
for x in a:
    take, skip = skip + x, max(take, skip)
print(max(take, skip))
```

At each house, either take it (plus the best that skipped the previous house) or skip it.

:::example Longest increasing subsequence (DP + binary search)
Print the length of the longest strictly increasing subsequence.

Input: `8` then `10 9 2 5 3 7 101 18` → Output: `4` (2, 3, 7, 18)
:::

```python
from bisect import bisect_left
n = int(input())
a = list(map(int, input().split()))
tails = []
for x in a:
    i = bisect_left(tails, x)
    if i == len(tails):
        tails.append(x)
    else:
        tails[i] = x
print(len(tails))
```

`tails[k]` is the smallest possible last value of an increasing subsequence of length k + 1. Binary search keeps it O(n log n).

:::example Edit distance (DP)
Print the minimum number of insertions, deletions or replacements to turn one string into another.

Input: `horse` and `ros` → Output: `3`
:::

```python
a = input().strip()
b = input().strip()
prev = list(range(len(b) + 1))
for i in range(1, len(a) + 1):
    cur = [i] + [0] * len(b)
    for j in range(1, len(b) + 1):
        if a[i - 1] == b[j - 1]:
            cur[j] = prev[j - 1]
        else:
            cur[j] = 1 + min(prev[j], cur[j - 1], prev[j - 1])
    prev = cur
print(prev[len(b)])
```

:::remember
DP checklist: (1) what does dp[i] or dp[i][j] mean? (2) what is the base case? (3) how does a state depend on smaller ones? (4) where is the final answer? Write these four lines before any code.
:::

:::practice leetcode focus=advanced
Practise greedy and DP problems in Coding Practice.
:::
