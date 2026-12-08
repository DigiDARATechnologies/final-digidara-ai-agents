---
title: Graphs and advanced patterns for SP/DSE
summary: Eight graph and advanced problems (BFS, Dijkstra, topological sort, union-find, binary search on the answer, prefix sums, two pointers) with tested solutions.
takeaways:
- Grids are graphs: each cell connects to its neighbours
- BFS gives shortest paths when every step costs the same; Dijkstra when steps have weights
- "Minimum value that works" problems are often binary search on the answer
---
The hard problem in the SP/DSE test is often a graph or a clever-search problem. Learn these patterns and you will recognise most of them.

The problems below are written in the Infosys style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Number of islands (grid BFS)
In a grid of 1s (land) and 0s (water), count the islands (groups of land connected up, down, left or right).

Input: `4 5` then `11000`, `11000`, `00100`, `00011` → Output: `3`
:::

```python
from collections import deque
r, c = map(int, input().split())
g = [list(input().strip()) for _ in range(r)]
islands = 0
for i in range(r):
    for j in range(c):
        if g[i][j] == "1":
            islands += 1
            g[i][j] = "0"
            q = deque([(i, j)])
            while q:
                x, y = q.popleft()
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < r and 0 <= ny < c and g[nx][ny] == "1":
                        g[nx][ny] = "0"
                        q.append((nx, ny))
print(islands)
```

:::example Shortest path in a grid (BFS)
In a grid of `.` (open) and `#` (wall), print the fewest steps from the top-left to the bottom-right, or -1.

Input: `3 3` then `...`, `.#.`, `...` → Output: `4`
:::

```python
from collections import deque
r, c = map(int, input().split())
g = [input().strip() for _ in range(r)]
dist = [[-1] * c for _ in range(r)]
if g[0][0] == ".":
    dist[0][0] = 0
    q = deque([(0, 0)])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < r and 0 <= ny < c and g[nx][ny] == "." and dist[nx][ny] == -1:
                dist[nx][ny] = dist[x][y] + 1
                q.append((nx, ny))
print(dist[r - 1][c - 1])
```

BFS visits cells in order of distance, so the first time it reaches a cell is the shortest way there.

:::example Shortest distances with weights (Dijkstra)
Given an undirected weighted graph, print the shortest distance from node 1 to every node (-1 if unreachable).

Input: `4 4` then edges `1 2 4`, `1 3 1`, `3 2 2`, `2 4 5` → Output: `0 3 1 8`
:::

```python
import heapq
n, m = map(int, input().split())
adj = [[] for _ in range(n + 1)]
for _ in range(m):
    u, v, w = map(int, input().split())
    adj[u].append((v, w))
    adj[v].append((u, w))
INF = float("inf")
dist = [INF] * (n + 1)
dist[1] = 0
pq = [(0, 1)]
while pq:
    d, u = heapq.heappop(pq)
    if d > dist[u]:
        continue
    for v, w in adj[u]:
        if d + w < dist[v]:
            dist[v] = d + w
            heapq.heappush(pq, (dist[v], v))
print(*[d if d != INF else -1 for d in dist[1:]])
```

A min-heap always expands the closest unfinished node. Works only with non-negative weights.

:::example Can all courses be finished? (topological sort)
There are n courses and m rules "a needs b". Print `Yes` if all courses can be finished (no cycle), otherwise `No`.

Input: `3 2` then `1 0`, `2 1` → Output: `Yes`
:::

```python
from collections import deque
n, m = map(int, input().split())
adj = [[] for _ in range(n)]
indeg = [0] * n
for _ in range(m):
    a, b = map(int, input().split())
    adj[b].append(a)
    indeg[a] += 1
q = deque(i for i in range(n) if indeg[i] == 0)
done = 0
while q:
    u = q.popleft()
    done += 1
    for v in adj[u]:
        indeg[v] -= 1
        if indeg[v] == 0:
            q.append(v)
print("Yes" if done == n else "No")
```

Kahn's algorithm: repeatedly take courses with no remaining prerequisites. If some are never taken, there is a cycle.

:::example Connected groups (union-find)
n people and m friendships are given. Print the number of separate friend groups.

Input: `5 3` then `1 2`, `2 3`, `4 5` → Output: `2`
:::

```python
n, m = map(int, input().split())
parent = list(range(n + 1))
def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x
for _ in range(m):
    a, b = map(int, input().split())
    parent[find(a)] = find(b)
print(len({find(i) for i in range(1, n + 1)}))
```

Union-find joins groups almost instantly; path compression keeps `find` fast.

:::example Minimum eating speed (binary search on the answer)
There are n piles of bananas and h hours. Each hour you eat up to k bananas from one pile. Print the minimum k to finish within h hours.

Input: `4 8` then `3 6 7 11` → Output: `4`
:::

```python
n, h = map(int, input().split())
piles = list(map(int, input().split()))
lo, hi = 1, max(piles)
while lo < hi:
    mid = (lo + hi) // 2
    hours = sum((p + mid - 1) // mid for p in piles)
    if hours <= h:
        hi = mid
    else:
        lo = mid + 1
print(lo)
```

If speed k works, every faster speed works too. That monotonic property lets you binary search k.

:::example Subarrays with sum k (prefix sums)
Count the contiguous subarrays whose sum is exactly k.

Input: `5 3` then `1 2 1 2 1` → Output: `4`
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
seen = {0: 1}
prefix = count = 0
for x in a:
    prefix += x
    count += seen.get(prefix - k, 0)
    seen[prefix] = seen.get(prefix, 0) + 1
print(count)
```

A subarray (i, j] sums to k when prefix[j] − prefix[i] = k. Counting earlier prefixes in a dictionary gives O(n).

:::example Unique triplets summing to zero (two pointers)
Count the distinct triplets of values that add up to 0.

Input: `6` then `-1 0 1 2 -1 -4` → Output: `2` ((−1, −1, 2) and (−1, 0, 1))
:::

```python
n = int(input())
a = sorted(map(int, input().split()))
triplets = set()
for i in range(n - 2):
    lo, hi = i + 1, n - 1
    while lo < hi:
        s = a[i] + a[lo] + a[hi]
        if s == 0:
            triplets.add((a[i], a[lo], a[hi]))
            lo += 1
            hi -= 1
        elif s < 0:
            lo += 1
        else:
            hi -= 1
print(len(triplets))
```

## Which pattern?

| If the problem says… | Try |
| --- | --- |
| grid, connected, regions | BFS / DFS |
| fewest steps, equal cost | BFS |
| shortest path with weights | Dijkstra |
| order of tasks, prerequisites | topological sort |
| groups, merging friends | union-find |
| minimum value that still works | binary search on the answer |
| subarray sum equals k | prefix sums + hash map |
| pairs or triplets in sorted data | two pointers |

:::practice leetcode focus=advanced
Practise graph and advanced problems in Coding Practice.
:::
