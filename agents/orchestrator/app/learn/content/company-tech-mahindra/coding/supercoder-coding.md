---
title: Tech Mahindra SuperCoder coding (advanced)
summary: Seven harder problems for candidates aiming at the higher-paying SuperCoder track, using binary search, dynamic programming, DFS and BFS, with tested solutions.
takeaways:
- SuperCoder roles are reported to pay more and need stronger coding
- Learn the classic DP problems: LIS, LCS, edit distance and knapsack
- Know DFS and BFS on grids; they appear often in harder rounds
---
Tech Mahindra is reported to offer a higher package for its **SuperCoder** track, chosen through a harder coding assessment. These problems are at that level. They are written for practice, not copied from any real paper, and every solution has been tested.

:::example Longest increasing subsequence
Print the length of the longest strictly increasing subsequence.

Input: `8`, `10 9 2 5 3 7 101 18` → Output: `4` (2, 3, 7, 18)
:::

```python
import bisect
n = int(input())
a = list(map(int, input().split()))
tails = []
for x in a:
    i = bisect.bisect_left(tails, x)
    if i == len(tails):
        tails.append(x)
    else:
        tails[i] = x
print(len(tails))
```

`tails[k]` is the smallest possible last value of an increasing subsequence of length k + 1. Binary search keeps it O(n log n).

:::example Edit distance
Print the minimum number of insertions, deletions and replacements to turn one word into another.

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

Each cell takes the best of delete, insert or replace. Keeping only the previous row uses O(m) memory.

:::example 0/1 knapsack
Each item can be taken once. Print the largest total value that fits in the capacity.

Input: `3 50`, weights `10 20 30`, values `60 100 120` → Output: `220`
:::

```python
n, cap = map(int, input().split())
weights = list(map(int, input().split()))
values = list(map(int, input().split()))
best = [0] * (cap + 1)
for w, v in zip(weights, values):
    for c in range(cap, w - 1, -1):
        best[c] = max(best[c], best[c - w] + v)
print(best[cap])
```

Loop the capacity **downwards** so each item is used at most once. Looping upwards would solve the unlimited version.

:::example Number of islands
In a grid of `1` (land) and `0` (water), count the groups of land connected up, down, left or right.

Input: `4 5` then `11000`, `11000`, `00100`, `00011` → Output: `3`
:::

```python
r, c = map(int, input().split())
grid = [list(input().strip()) for _ in range(r)]
count = 0
for i in range(r):
    for j in range(c):
        if grid[i][j] == "1":
            count += 1
            stack = [(i, j)]
            grid[i][j] = "0"
            while stack:
                x, y = stack.pop()
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < r and 0 <= ny < c and grid[nx][ny] == "1":
                        grid[nx][ny] = "0"
                        stack.append((nx, ny))
print(count)
```

Each time you find land, flood-fill the whole island so it is counted once. A stack avoids recursion limits.

:::example Minimum jumps
a[i] is the farthest jump from position i. Print the fewest jumps to reach the last position, or -1.

Input: `5`, `2 3 1 1 4` → `2`; `5`, `3 2 1 0 4` → `-1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
jumps = end = farthest = 0
answer = 0
for i in range(n - 1):
    farthest = max(farthest, i + a[i])
    if i == end:
        if farthest <= i:
            answer = -1
            break
        jumps += 1
        end = farthest
print(answer if answer == -1 else jumps)
```

A greedy BFS by levels: `end` is the edge of the current jump, and `farthest` is how far the next jump can go. O(n).

:::example Longest common subsequence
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

Matching characters extend the diagonal; otherwise take the better of skipping a character from either string.

:::example Shortest path in a grid
Move up, down, left or right through `.` cells, avoiding `#`. Print the fewest steps from top-left to bottom-right, or -1.

Input: `3 3` then `...`, `.#.`, `...` → Output: `4`
:::

```python
from collections import deque
r, c = map(int, input().split())
grid = [input().strip() for _ in range(r)]
dist = [[-1] * c for _ in range(r)]
answer = -1
if grid[0][0] == "." and grid[r - 1][c - 1] == ".":
    dist[0][0] = 0
    q = deque([(0, 0)])
    while q:
        x, y = q.popleft()
        if (x, y) == (r - 1, c - 1):
            answer = dist[x][y]
            break
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < r and 0 <= ny < c and grid[nx][ny] == "." and dist[nx][ny] == -1:
                dist[nx][ny] = dist[x][y] + 1
                q.append((nx, ny))
print(answer)
```

BFS explores cells in order of distance, so the first time it reaches the target is the shortest path.

:::interview
For SuperCoder interviews, be ready to explain the brute-force idea, why it is slow, and how your DP or BFS solution improves it, with time and space complexity.
:::

:::practice leetcode focus=advanced
Practise harder problems in Coding Practice.
:::
