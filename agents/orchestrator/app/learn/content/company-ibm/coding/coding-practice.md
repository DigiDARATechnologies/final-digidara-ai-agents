---
title: IBM coding practice (medium)
summary: Eight medium problems on hashing, matrices, sorting, heaps and dynamic programming, at the level reported for the harder IBM coding questions, with tested solutions.
takeaways:
- Harder IBM problems need efficient solutions to pass the large hidden test cases
- Hash maps, two-pointer scans on sorted data, heaps and simple DP solve most of them
- Be ready to explain your approach and its complexity in the interview
---
These problems are a step above the basics and match the harder questions candidates report in IBM's coding test, as well as the problems asked in technical interviews. They are written for practice, not copied from any real paper, and every solution has been tested.

:::tip
HackerRank shows the constraints under each problem. If n can reach 10⁵, an O(n²) solution will usually time out on the larger hidden tests.
:::

:::example Two sum
Print the indexes of two different elements that add up to the target, or -1.

Input: `4 9`, `2 7 11 15` → Output: `0 1`
:::

```python
n, target = map(int, input().split())
a = list(map(int, input().split()))
index = {}
for i, x in enumerate(a):
    if target - x in index:
        print(index[target - x], i)
        break
    index[x] = i
else:
    print(-1)
```

Store each value's index in a dictionary; for each new value, check whether its partner has been seen. O(n). `3 3` with target 6 checks that one element is not used twice.

:::example Longest consecutive sequence
Print the length of the longest run of consecutive integers that can be formed from the values.

Input: `100 4 200 1 3 2` → Output: `4` (1, 2, 3, 4)
:::

```python
a = set(map(int, input().split()))
best = 0
for x in a:
    if x - 1 not in a:
        length = 1
        while x + length in a:
            length += 1
        best = max(best, length)
print(best)
```

Put the values in a set and start counting only from numbers whose predecessor is missing. Each number is visited a constant number of times, so it is O(n).

:::example Spiral order
Print the elements of an r × c matrix in clockwise spiral order.

Input: `3 3` then `1 2 3`, `4 5 6`, `7 8 9` → Output: `1 2 3 6 9 8 7 4 5`
:::

```python
r, c = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
top, bottom, left, right = 0, r - 1, 0, c - 1
out = []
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

Keep four borders and shrink them after each side. The two `if` checks stop a single remaining row or column from being printed twice.

:::example Minimum platforms
Given arrival and departure times of n trains (as numbers like 940 for 9:40), print the fewest platforms needed so no train waits.

Input: `6`, arrivals `900 940 950 1100 1500 1800`, departures `910 1200 1120 1130 1900 2000` → Output: `3`
:::

```python
n = int(input())
arrive = sorted(map(int, input().split()))
depart = sorted(map(int, input().split()))
i = j = current = best = 0
while i < n:
    if arrive[i] <= depart[j]:
        current += 1
        best = max(best, current)
        i += 1
    else:
        current -= 1
        j += 1
print(best)
```

Sort both lists and sweep through time: an arrival needs a platform, a departure frees one. The answer is the highest count seen. A train arriving at the same time another departs needs its own platform here (`<=`).

:::example Product of all other elements
For each position, print the product of all the other elements, without using division.

Input: `1 2 3 4` → Output: `24 12 8 6`
:::

```python
a = list(map(int, input().split()))
n = len(a)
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

Multiply the product of everything to the left by the product of everything to the right. This also works with zeros, where division would fail.

:::example K-th largest element
Print the k-th largest element.

Input: `6 2`, `3 2 1 5 6 4` → Output: `5`
:::

```python
import heapq
n, k = map(int, input().split())
a = list(map(int, input().split()))
heap = []
for x in a:
    heapq.heappush(heap, x)
    if len(heap) > k:
        heapq.heappop(heap)
print(heap[0])
```

Keep a min-heap of the k largest values seen; its top is the answer. O(n log k), better than sorting when k is small.

:::example String rotation
Print `Yes` if the second string is a rotation of the first.

Input: `abcd` and `cdab` → `Yes`; `abcd` and `acbd` → `No`
:::

```python
a = input().strip()
b = input().strip()
print("Yes" if len(a) == len(b) and b in a + a else "No")
```

Every rotation of a appears inside a + a. The length check stops `aaa` from matching inside `aaaa`.

:::example Fewest coins
Given coin values and an amount, print the fewest coins that make the amount, or -1 if it is impossible.

Input: coins `1 2 5`, amount `11` → `3` (5 + 5 + 1); coins `1 3 4`, amount `6` → `2` (3 + 3)
:::

```python
coins = list(map(int, input().split()))
amount = int(input())
INF = float("inf")
best = [0] + [INF] * amount
for x in range(1, amount + 1):
    for c in coins:
        if c <= x and best[x - c] + 1 < best[x]:
            best[x] = best[x - c] + 1
print(best[amount] if best[amount] != INF else -1)
```

Dynamic programming: best[x] = 1 + the best of best[x − coin]. Greedy fails for `1 3 4` with 6 (4 + 1 + 1 uses three coins).

:::interview
IBM interviewers often ask you to explain your test solutions or solve a similar problem live. Know the brute-force idea, the faster idea and the complexity of both for every problem above.
:::

:::practice leetcode focus=arrays
Practise medium problems in Coding Practice.
:::
